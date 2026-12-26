/**
 * Builds a Foundry module with the compendiums of one source.
 *
 * Two passes: first every entry gets its `_id` and is registered as a link target,
 * then the conversion runs. That way `{@spell ...}`, `{@creature ...}` and so on
 * become `@UUID[...]` links whatever order the documents are built in.
 */
import fs from "node:fs";
import path from "node:path";
import {BuildContext} from "./context.mjs";
import {selectEntries} from "./select.mjs";
import {convertSpell} from "./convert/spell.mjs";
import {convertItem} from "./convert/item.mjs";
import {convertFeat, convertOptionalFeature, optionalFeatureGroup} from "./convert/feature.mjs";
import {convertClass, convertFeatures, convertSubclass, planFeatures, subEntities} from "./convert/class.mjs";
import {convertRace} from "./convert/race.mjs";
import {convertMonster} from "./convert/monster.mjs";
import {convertBookSection, convertHazard, convertObject, convertRule} from "./convert/journal.mjs";
import {featItem} from "./convert/common.mjs";
import {slugify} from "./ids.mjs";
import {applyFoundryData} from "./foundry-data.mjs";

const PACKS = {
	"spells": {label: "Spells", type: "Item"},
	"items": {label: "Items", type: "Item"},
	"feats": {label: "Feats", type: "Item"},
	"options": {label: "Class Options", type: "Item"},
	"classes": {label: "Classes & Subclasses", type: "Item"},
	"class-features": {label: "Class Features", type: "Item"},
	"species": {label: "Species", type: "Item"},
	"creatures": {label: "Creatures", type: "Actor"},
	"rules": {label: "Rules", type: "JournalEntry"},
};

const ITEM_FOLDERS = {weapon: "Weapons", equipment: "Equipment", consumable: "Consumables", tool: "Tools", loot: "Loot", container: "Containers"};

function spellFolder (level) {
	return level === 0 ? "Cantrips" : `Level ${level}`;
}

/**
 * @param {object} opts
 * @param {string} opts.source
 * @param {string} opts.edition       "2024" | "2014"
 * @param {boolean} opts.keepReprints
 * @param {string[]} [opts.keepReprintsOf] Types whose reprinted entries are kept anyway (e.g. ["item"])
 * @param {string[]} [opts.bookSections]  Names of book sections to add to the Rules pack
 * @param {string} opts.moduleId
 * @param {string} opts.outDir        Output folder (the module ends up in outDir/<moduleId>)
 * @param {boolean} opts.pack         Compile LevelDB with the Foundry CLI
 */
export async function build (opts) {
	const ctx = new BuildContext({moduleId: opts.moduleId, source: opts.source});
	for (const [name, meta] of Object.entries(PACKS)) ctx.pack(name, {...meta, label: `${meta.label} (${opts.source})`});

	const sel = await selectEntries(ctx, opts);
	const rules = opts.edition === "2024" ? "2024" : "2014";

	/* ---------------- Pass 1: ids and links ---------------- */
	const plan = (pack, prop, ent, key) => {
		const id = ctx.docId(pack, key ?? `${prop}|${ent.name}|${ent.source}`);
		ctx.register(prop, ent, ctx.uuid(pack, id));
		return {id, ent};
	};

	const spells = sel.spells.map(e => plan("spells", "spell", e));
	const items = sel.items.map(e => plan("items", "item", e));
	const feats = sel.feats.map(e => plan("feats", "feat", e));
	const options = sel.optionalfeatures.map(e => plan("options", "optionalfeature", e));
	const races = sel.races.map(e => plan("species", "race", e));
	const monsters = sel.monsters.map(e => plan("creatures", "monster", e));
	const variantrules = sel.variantrules.map(e => plan("rules", "variantrule", e));
	const hazards = sel.hazards.map(e => plan("rules", "hazard", e));
	const objects = sel.objects.map(e => plan("rules", "object", e));

	const classes = sel.classes.map(cls => ({
		...plan("classes", "class", cls),
		planned: planFeatures(ctx, {pack: "class-features", owner: cls, featureProp: "classFeature"}),
	}));
	const subclasses = sel.subclasses.map(sc => ({
		...plan("classes", "subclass", sc, `subclass|${sc.className}|${sc.classSource}|${sc.shortName}|${sc.source}`),
		planned: planFeatures(ctx, {pack: "class-features", owner: sc, featureProp: "subclassFeature"}),
	}));
	const optionalClassFeatures = sel.classFeatures.map(f => plan("class-features", "classFeature", f,
		`classFeature|${f.className}|${f.classSource}|${f.level}|${f.name}|${f.source}`));

	// Items defined inside features (subEntities in foundry.json), e.g. the Armorer's weapons
	const extraItems = [...classes, ...subclasses]
		.flatMap(it => subEntities(it.planned))
		.map(e => plan("items", "item", e));

	/* ---------------- Pass 2: conversion ---------------- */
	const add = (pack, doc) => ctx.addDoc(pack, doc);

	spells.forEach(({id, ent}) => add("spells", convertSpell(ctx, {id, ent, folder: ctx.folder("spells", spellFolder(ent.level))})));

	[...items, ...extraItems].forEach(({id, ent}) => {
		const doc = convertItem(ctx, {id, ent});
		doc.folder = ctx.folder("items", ITEM_FOLDERS[doc.type] ?? "Other");
		// Variants expanded onto each base item ("Adamantine Longsword"...) go in a subfolder per variant
		if (ent.genericVariant?.name) doc.folder = ctx.folder("items", ent.genericVariant.name, doc.folder);
		add("items", doc);
	});

	feats.forEach(({id, ent}) => add("feats", convertFeat(ctx, {id, ent})));

	options.forEach(({id, ent}) => add("options", convertOptionalFeature(ctx, {id, ent, folder: ctx.folder("options", optionalFeatureGroup(ent))})));

	races.forEach(({id, ent}) => add("species", convertRace(ctx, {id, ent})));

	monsters.forEach(({id, ent}) => add("creatures", convertMonster(ctx, {id, ent})));

	for (const {id, ent: cls, planned} of classes) {
		add("classes", convertClass(ctx, {id, cls, planned, rules: cls.edition === "one" ? "2024" : "2014", folder: ctx.folder("classes", cls.name)}));
		const folder = ctx.folder("class-features", cls.name);
		convertFeatures(ctx, {owner: cls, planned, folder, rules: cls.edition === "one" ? "2024" : "2014"}).forEach(doc => add("class-features", doc));
	}

	for (const {id, ent: sc, planned} of subclasses) {
		add("classes", convertSubclass(ctx, {id, sc, planned, rules, folder: ctx.folder("classes", sc.className)}));
		const folder = ctx.folder("class-features", sc.name, ctx.folder("class-features", sc.className));
		convertFeatures(ctx, {owner: sc, planned, folder, rules}).forEach(doc => add("class-features", doc));
	}

	optionalClassFeatures.forEach(({id, ent}) => {
		const doc = featItem(ctx, {id, ent, typeValue: "class", requirements: `${ent.className} ${ent.level}`});
		doc.folder = ctx.folder("class-features", ent.className, ctx.folder("class-features", "Optional Class Features"));
		applyFoundryData(ctx, doc, ctx.foundry.get("classFeature", ent));
		add("class-features", doc);
	});

	variantrules.forEach(({id, ent}) => add("rules", convertRule(ctx, {id, ent, folder: ctx.folder("rules", "Variant Rules")})));
	hazards.forEach(({id, ent}) => add("rules", convertHazard(ctx, {id, ent, folder: ctx.folder("rules", "Hazards")})));
	objects.forEach(({id, ent}) => add("rules", convertObject(ctx, {id, ent, folder: ctx.folder("rules", "Objects")})));

	for (const name of opts.bookSections || []) {
		const section = findBookSection(opts.source, name);
		if (!section) {
			ctx.warn(`sezione del libro non trovata: "${name}"`);
			continue;
		}
		const id = ctx.docId("rules", `book|${opts.source}|${section.name}`);
		add("rules", convertBookSection(ctx, {id, section, folder: ctx.folder("rules", "Book")}));
	}

	/* ---------------- Writing ---------------- */
	const result = await writeModule(ctx, opts);
	return {ctx, ...result};
}

/* -------------------------------------------- */

async function writeModule (ctx, opts) {
	const moduleDir = path.join(opts.outDir, ctx.moduleId);
	const srcDir = path.join(opts.outDir, "src", ctx.moduleId);
	fs.rmSync(moduleDir, {recursive: true, force: true});
	fs.rmSync(srcDir, {recursive: true, force: true});

	const packs = [...ctx.packs.values()].filter(p => p.docs.length);

	for (const p of packs) {
		const dir = path.join(srcDir, p.name);
		fs.mkdirSync(dir, {recursive: true});
		// Folders only if used, and with their parents
		const usedFolders = new Set();
		const byId = new Map([...p.folders.values()].map(f => [f._id, f]));
		const markUsed = id => { while (id && !usedFolders.has(id)) { usedFolders.add(id); id = byId.get(id)?.folder; } };
		p.docs.forEach(d => markUsed(d.folder));
		for (const f of p.folders.values()) {
			if (!usedFolders.has(f._id)) continue;
			fs.writeFileSync(path.join(dir, `_folder_${slugify(f.name)}_${f._id}.json`), `${JSON.stringify(f, null, "\t")}\n`);
		}
		for (const d of p.docs) {
			fs.writeFileSync(path.join(dir, `${slugify(d.name) || "entry"}_${d._id}.json`), `${JSON.stringify(d, null, "\t")}\n`);
		}
	}

	const version = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
	const manifest = {
		id: ctx.moduleId,
		title: `${ctx.sourceFull} (5etools)`,
		description: `Compendiums for dnd5e generated from the 5etools data (${ctx.sourceFull}, ${opts.edition === "2024" ? "latest versions, 2024 classes" : "2014 versions"}). For personal use.`,
		version,
		authors: [{name: "5etools-src"}],
		compatibility: {minimum: "13", verified: "13"},
		relationships: {systems: [{id: "dnd5e", type: "system", compatibility: {minimum: "5.0.0"}}]},
		packs: packs.map(p => ({
			name: p.name,
			label: p.label,
			path: `packs/${p.name}`,
			type: p.type,
			system: "dnd5e",
			ownership: {PLAYER: "OBSERVER", ASSISTANT: "OWNER"},
			flags: {},
		})),
		packFolders: [{name: ctx.sourceFull, sorting: "m", color: null, packs: packs.map(p => p.name), folders: []}],
		flags: {},
	};
	fs.mkdirSync(moduleDir, {recursive: true});
	fs.writeFileSync(path.join(moduleDir, "module.json"), `${JSON.stringify(manifest, null, "\t")}\n`);

	let compiled = false;
	if (opts.pack) {
		let compilePack;
		try {
			({compilePack} = await import("@foundryvtt/foundryvtt-cli"));
		} catch {
			ctx.warn("@foundryvtt/foundryvtt-cli is not installed (run `npm install` in foundry/): only the JSON sources were written");
		}
		if (compilePack) {
			for (const p of packs) await compilePack(path.join(srcDir, p.name), path.join(moduleDir, "packs", p.name));
			compiled = true;
		}
	}

	return {moduleDir, srcDir, packs, compiled};
}

/* -------------------------------------------- */

/** The first section or subsection of the book with this name (case ignored), searched depth-first. */
function findBookSection (source, name) {
	const file = path.join("data", "book", `book-${source.toLowerCase()}.json`);
	if (!fs.existsSync(file)) return null;
	const want = name.toLowerCase();
	const find = node => {
		if (Array.isArray(node)) {
			for (const it of node) {
				const found = find(it);
				if (found) return found;
			}
			return null;
		}
		if (!node || typeof node !== "object") return null;
		if (typeof node.name === "string" && node.name.toLowerCase() === want && node.entries) return node;
		return find(node.entries);
	};
	const books = JSON.parse(fs.readFileSync(file, "utf-8")).bookData || [];
	return find(books.map(it => it.data));
}

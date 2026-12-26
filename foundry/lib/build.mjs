/**
 * Builds a Foundry module with the compendiums of one source, or of several (bundle).
 *
 * Two passes: first every entry gets its `_id` and is registered as a link target,
 * then the conversion runs. That way `{@spell ...}`, `{@creature ...}` and so on
 * become `@UUID[...]` links whatever order the documents are built in. In a bundle
 * the first pass runs for every book before any conversion, so links between books
 * of the same module work too.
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
import {applyFoundryData, FoundryData} from "./foundry-data.mjs";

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
	const convert = await planBook(ctx, opts);
	convert();
	const result = await writeModule([ctx], {
		...opts,
		title: `${ctx.sourceFull} (5etools)`,
		description: `Compendiums for dnd5e generated from the 5etools data (${ctx.sourceFull}, ${opts.edition === "2024" ? "latest versions, 2024 classes" : "2014 versions"}). For personal use.`,
	});
	return {ctx, ...result};
}

/**
 * One module with several books: each book has its own packs ("tce-spells", "xge-spells"...),
 * grouped in the sidebar under a folder per book, inside "Books" or "Adventures".
 *
 * @param {object} opts
 * @param {string} opts.moduleId
 * @param {string} opts.title
 * @param {string} opts.edition
 * @param {object[]} opts.books   [{source, keepReprints, keepReprintsOf, bookSections}]
 * @param {string} opts.outDir
 * @param {boolean} opts.pack
 */
export async function buildBundle (opts) {
	const shared = {links: new Map(), summonInfo: new Map(), foundry: new FoundryData()};
	const ctxs = [];
	const converts = [];
	for (const book of opts.books) {
		const ctx = new BuildContext({moduleId: opts.moduleId, source: book.source, packPrefix: `${book.source.toLowerCase()}-`, shared});
		converts.push(await planBook(ctx, {...book, edition: opts.edition}));
		ctxs.push(ctx);
	}
	converts.forEach(convert => convert());
	const result = await writeModule(ctxs, {
		...opts,
		description: `Compendiums for dnd5e generated from the 5etools data: ${ctxs.map(c => c.sourceFull).join(", ")}. For personal use.`,
	});
	return {ctxs, ...result};
}

/**
 * Selection and first pass for one book. Returns the function that runs the second pass.
 */
async function planBook (ctx, opts) {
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
	return () => convertBook(ctx, opts, {spells, items, extraItems, feats, options, races, monsters, variantrules, hazards, objects, classes, subclasses, optionalClassFeatures});
}

function convertBook (ctx, opts, {spells, items, extraItems, feats, options, races, monsters, variantrules, hazards, objects, classes, subclasses, optionalClassFeatures}) {
	const add = (pack, doc) => ctx.addDoc(pack, doc);
	const rules = opts.edition === "2024" ? "2024" : "2014";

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
}

/* -------------------------------------------- */

/**
 * Writes the JSON sources, module.json and (with opts.pack) the LevelDB packs.
 * With one context the packs go in a sidebar folder named after the book; with several
 * (bundle) in a folder per book, under "Books" and "Adventures" inside opts.title.
 */
async function writeModule (ctxs, opts) {
	const moduleId = ctxs[0].moduleId;
	const moduleDir = path.join(opts.outDir, moduleId);
	const srcDir = path.join(opts.outDir, "src", moduleId);
	fs.rmSync(moduleDir, {recursive: true, force: true});
	fs.rmSync(srcDir, {recursive: true, force: true});

	const usedPacks = ctx => [...ctx.packs.values()].filter(p => p.docs.length);
	const packs = ctxs.flatMap(usedPacks);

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

	const bookFolder = (ctx, sort) => ({name: ctx.sourceFull, sorting: "m", sort, color: null, packs: usedPacks(ctx).map(p => p.name), folders: []});
	let packFolders;
	if (ctxs.length === 1) {
		packFolders = [bookFolder(ctxs[0], 0)];
	} else {
		const byName = (a, b) => a.sourceFull.localeCompare(b.sourceFull);
		const adventures = ctxs.filter(c => Parser.SOURCES_ADVENTURES.has(c.source)).sort(byName);
		const books = ctxs.filter(c => !Parser.SOURCES_ADVENTURES.has(c.source)).sort(byName);
		packFolders = [{
			name: opts.title,
			sorting: "m",
			color: null,
			packs: [],
			folders: [
				{name: "Books", sorting: "a", sort: 0, color: null, packs: [], folders: books.map((c, i) => bookFolder(c, i))},
				{name: "Adventures", sorting: "a", sort: 1, color: null, packs: [], folders: adventures.map((c, i) => bookFolder(c, i))},
			].filter(f => f.folders.length),
		}];
	}

	const version = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
	const manifest = {
		id: moduleId,
		title: opts.title,
		description: opts.description,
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
		packFolders,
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
			ctxs[0].warn("@foundryvtt/foundryvtt-cli is not installed (run `npm install` in foundry/): only the JSON sources were written");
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

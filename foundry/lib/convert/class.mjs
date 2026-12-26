/**
 * Classes and subclasses -> `class` / `subclass` items with advancement, and their
 * features -> `feat` items (type "class") granted level by level with ItemGrant.
 *
 * The DataLoader returns `classFeatures` / `subclassFeatures` already expanded:
 * a list of groups (one per level), each with feature objects. The first group of a
 * subclass is usually a "container" (named like the subclass) with the introduction
 * and the level's features nested inside.
 */
import {applyFoundryData} from "../foundry-data.mjs";
import {makeId} from "../ids.mjs";
import {featItem, stripFeatureHeader} from "./common.mjs";

/* -------------------------------------------- */
/*  Splitting the features                      */
/* -------------------------------------------- */

/**
 * @return {{intro: Array, features: {ent: object, level: number, entries: Array}[]}}
 *   `level` is that of the group, not that of the object: in the adaptations to the 2024
 *   classes some features keep their old level but are gained at the new one.
 */
export function splitFeatures (owner, featureProp) {
	const intro = [];
	const features = [];
	let isFirst = true;

	const isFeature = e => e && typeof e === "object" && e.__prop === featureProp && e.name;

	const walk = (f, level, isTop) => {
		const own = [];
		const kids = [];
		(f.entries || []).forEach(e => (isFeature(e) ? kids : own).push(e));

		if (!f.name) {
			if (own.length) intro.push(...own);
			kids.forEach(k => walk(k, level, false));
			return;
		}

		// Subclass container: its text becomes the description of the subclass item
		if (isTop && isFirst && featureProp === "subclassFeature" && kids.length) {
			isFirst = false;
			intro.push(...own);
			kids.forEach(k => walk(k, level, false));
			return;
		}
		isFirst = false;

		features.push({ent: f, level, entries: stripFeatureHeader(own)});
		kids.forEach(k => walk(k, level, false));
	};

	let seenSubclassGain = false;
	for (const group of owner[featureProp === "subclassFeature" ? "subclassFeatures" : "classFeatures"] || []) {
		for (const top of [group].flat()) {
			if (!top || typeof top !== "object") continue;
			// "Subclass Feature" at later levels is a placeholder: the subclass grants the real feature.
			// Only the first one, where the subclass is chosen, is kept.
			if (top.gainSubclassFeature) {
				if (seenSubclassGain) continue;
				seenSubclassGain = true;
			}
			walk(top, top.level, true);
		}
	}
	return {intro, features};
}

/* -------------------------------------------- */
/*  Proficiencies -> Trait advancement          */
/* -------------------------------------------- */

const SKILLS = {
	"acrobatics": "acr",
	"animal handling": "ani",
	"arcana": "arc",
	"athletics": "ath",
	"deception": "dec",
	"history": "his",
	"insight": "ins",
	"intimidation": "itm",
	"investigation": "inv",
	"medicine": "med",
	"nature": "nat",
	"perception": "prc",
	"performance": "prf",
	"persuasion": "per",
	"religion": "rel",
	"sleight of hand": "slt",
	"stealth": "ste",
	"survival": "sur",
};

const TOOLS = {
	"alchemist's supplies": "art:alchemist",
	"brewer's supplies": "art:brewer",
	"calligrapher's supplies": "art:calligrapher",
	"carpenter's tools": "art:carpenter",
	"cartographer's tools": "art:cartographer",
	"cobbler's tools": "art:cobbler",
	"cook's utensils": "art:cook",
	"glassblower's tools": "art:glassblower",
	"jeweler's tools": "art:jeweler",
	"leatherworker's tools": "art:leatherworker",
	"mason's tools": "art:mason",
	"painter's supplies": "art:painter",
	"potter's tools": "art:potter",
	"smith's tools": "art:smith",
	"tinker's tools": "art:tinker",
	"weaver's tools": "art:weaver",
	"woodcarver's tools": "art:woodcarver",
	"disguise kit": "disg",
	"forgery kit": "forg",
	"herbalism kit": "herb",
	"navigator's tools": "navg",
	"poisoner's kit": "pois",
	"thieves' tools": "thief",
};

const LANGUAGES = {
	common: "standard:common",
	dwarvish: "standard:dwarvish",
	elvish: "standard:elvish",
	giant: "standard:giant",
	gnomish: "standard:gnomish",
	goblin: "standard:goblin",
	halfling: "standard:halfling",
	orc: "standard:orc",
	abyssal: "exotic:abyssal",
	celestial: "exotic:celestial",
	"deep speech": "exotic:deep",
	draconic: "exotic:draconic",
	infernal: "exotic:infernal",
	primordial: "exotic:primordial",
	sylvan: "exotic:sylvan",
	undercommon: "exotic:undercommon",
};

const ARMOR = {light: "armor:lgt", medium: "armor:med", heavy: "armor:hvy", shield: "armor:shl", shields: "armor:shl"};
const WEAPONS = {simple: "weapon:sim", martial: "weapon:mar"};

/**
 * Proficiencies of a feature (`entryData` from foundry.json, or the fields of the entry itself)
 * -> list of Trait configurations.
 */
function traitConfigs (data) {
	const out = [];
	const block = (list, map, prefix, {anyPool}) => {
		const grants = [];
		const choices = [];
		for (const obj of list || []) {
			for (const [k, v] of Object.entries(obj)) {
				if (k === "choose") {
					const pool = (v.from || []).map(it => map(it)).filter(Boolean);
					if (pool.length) choices.push({count: v.count ?? 1, pool});
				} else if (k === "any" || k === "anyStandard") {
					choices.push({count: v, pool: [anyPool]});
				} else if (k === "anyArtisansTool") {
					choices.push({count: v, pool: ["tool:art:*"]});
				} else if (v === true) {
					const key = map(k);
					if (key) grants.push(key);
				}
			}
		}
		if (grants.length || choices.length) out.push({mode: "default", grants, choices, prefix});
	};

	block(data.skillProficiencies, s => SKILLS[s] && `skills:${SKILLS[s]}`, "skills", {anyPool: "skills:*"});
	block(data.toolProficiencies, t => TOOLS[t] && `tool:${TOOLS[t]}`, "tool", {anyPool: "tool:*"});
	block(data.languageProficiencies, l => LANGUAGES[l] && `languages:${LANGUAGES[l]}`, "languages", {anyPool: "languages:*"});
	block(data.armorProficiencies, a => ARMOR[a], "armor", {anyPool: "armor:*"});
	block(data.weaponProficiencies, w => WEAPONS[w], "weapon", {anyPool: "weapon:*"});
	block(data.savingThrowProficiencies, s => `saves:${s}`, "saves", {anyPool: "saves:*"});

	const simple = (list, prefix) => {
		const grants = (list || []).filter(it => typeof it === "string").map(it => `${prefix}:${it}`);
		if (grants.length) out.push({mode: "default", grants, choices: []});
	};
	simple(data.resist, "dr");
	simple(data.immune, "di");
	simple(data.vulnerable, "dv");
	simple(data.conditionImmune, "ci");

	for (const obj of data.expertise || []) {
		if (obj.anyProficientSkill) out.push({mode: "expertise", grants: [], choices: [{count: obj.anyProficientSkill, pool: ["skills:*"]}]});
	}
	return out;
}

export function traitAdvancements (docId, {name, level, data, key}) {
	return traitConfigs(data).map((cfg, i) => ({
		_id: makeId(docId, "trait", key, i),
		type: "Trait",
		level,
		title: name,
		hint: "",
		configuration: {mode: cfg.mode, allowReplacements: false, grants: cfg.grants, choices: cfg.choices},
		value: {chosen: []},
		classRestriction: "",
	}));
}

function itemGrant (docId, level, uuids) {
	return {
		_id: makeId(docId, "grant", level),
		type: "ItemGrant",
		level,
		title: "Features",
		hint: "",
		configuration: {items: uuids.map(uuid => ({uuid, optional: false})), optional: false, spell: null},
		value: {},
	};
}

/* -------------------------------------------- */
/*  Class and subclass features                 */
/* -------------------------------------------- */

/**
 * Plans the features of a class or subclass: assigns ids and registers links.
 * Call it for every class/subclass BEFORE converting anything.
 */
export function planFeatures (ctx, {pack, owner, featureProp}) {
	const {intro, features} = splitFeatures(owner, featureProp);
	const planned = [];
	for (const f of features) {
		const extra = ctx.foundry.get(featureProp, f.ent);
		if (extra?.isIgnored) continue;
		const key = [featureProp, owner.className ?? owner.name, owner.shortName ?? "", owner.classSource ?? owner.source, owner.source, f.level, f.ent.name].join("|");
		const id = ctx.docId(pack, key);
		const uuid = ctx.uuid(pack, id);
		ctx.register(featureProp, f.ent, uuid);
		planned.push({...f, id, uuid, extra});
	}
	return {intro, features: planned};
}

export function convertFeatures (ctx, {owner, planned, folder, rules}) {
	return planned.features.map(f => {
		const doc = featItem(ctx, {
			id: f.id,
			ent: f.ent,
			entries: f.entries,
			typeValue: "class",
			requirements: `${owner.name} ${f.level}`,
			rules,
		});
		doc.folder = folder;
		applyFoundryData(ctx, doc, f.extra);
		return doc;
	});
}

/** Items in `subEntities` of foundry.json (e.g. the Armorer's weapons). */
export function subEntities (planned) {
	return planned.features.flatMap(f => f.extra?.subEntities?.item || []);
}

const CASTER_PROGRESSION = {"full": "full", "1/2": "half", "1/3": "third", "pact": "pact", "artificer": "artificer"};

function proficiencyAdvancements (docId, planned) {
	return planned.features.flatMap(f => {
		const data = {...(f.extra?.entryData || {})};
		return traitAdvancements(docId, {name: f.ent.name, level: f.level, data, key: f.id});
	});
}

function grantsByLevel (docId, planned) {
	const byLevel = new Map();
	planned.features.forEach(f => byLevel.set(f.level, [...(byLevel.get(f.level) || []), f.uuid]));
	return [...byLevel.entries()].sort((a, b) => a[0] - b[0]).map(([lvl, uuids]) => itemGrant(docId, lvl, uuids));
}

export function convertSubclass (ctx, {id, sc, planned, folder = null, rules}) {
	const doc = {
		_id: id,
		name: sc.name,
		type: "subclass",
		folder,
		system: {
			description: {value: ctx.html.render(planned.intro), chat: ""},
			identifier: ctx.identifier(sc.shortName),
			classIdentifier: ctx.identifier(sc.className),
			source: ctx.sourceField(sc, {rules}),
			spellcasting: {progression: CASTER_PROGRESSION[sc.casterProgression] ?? "none", ability: sc.spellcastingAbility ?? ""},
			advancement: [
				...grantsByLevel(id, planned),
				...proficiencyAdvancements(id, planned),
			],
		},
		effects: [],
	};
	applyFoundryData(ctx, doc, ctx.foundry.get("subclass", sc));
	return doc;
}

/** Class table (level, proficiency bonus, features, extra columns) for the description. */
function classTable (ctx, cls) {
	const featuresAt = lvl => (cls.classFeatures || []).flat()
		.filter(f => f && typeof f === "object" && f.level === lvl && f.name)
		.map(f => f.name);
	const groups = cls.classTableGroups || [];
	const labels = ["Level", "Proficiency Bonus", "Features", ...groups.flatMap(g => g.colLabels || [])];
	const rows = [];
	for (let lvl = 1; lvl <= 20; ++lvl) {
		const extra = groups.flatMap(g => {
			const row = (g.rows || g.rowsSpellProgression || [])[lvl - 1] || [];
			return row.map(c => (typeof c === "object" && c !== null ? (c.value ?? c.toRoll?.map(d => `${d.number}d${d.faces}`).join("+") ?? "") : c));
		});
		rows.push([String(lvl), `+${Math.ceil(lvl / 4) + 1}`, featuresAt(lvl).join(", ") || "—", ...extra.map(v => (v === 0 ? "—" : String(v)))]);
	}
	return ctx.html.render({type: "table", caption: cls.name, colLabels: labels, rows});
}

export function convertClass (ctx, {id, cls, planned, folder = null, rules}) {
	const asiLevels = planned.features.filter(f => /^ability score improvement$/i.test(f.ent.name)).map(f => f.level);
	const subclassLevel = (cls.classFeatures || []).flat()
		.find(it => it && typeof it === "object" && it.gainSubclassFeature)?.level ??
		planned.features.find(f => f.ent.name === cls.subclassTitle)?.level ?? 3;

	const advancement = [
		{_id: makeId(id, "hp"), type: "HitPoints", configuration: {}, value: {}, title: "Hit Points", hint: ""},
		...grantsByLevel(id, planned),
		{_id: makeId(id, "subclass"), type: "Subclass", level: subclassLevel, title: cls.subclassTitle || "Subclass", configuration: {}, value: {}},
		...asiLevels.map(lvl => ({
			_id: makeId(id, "asi", lvl),
			type: "AbilityScoreImprovement",
			level: lvl,
			title: "Ability Score Improvement",
			configuration: {points: 2, fixed: {}, cap: 2},
			value: {type: "asi"},
		})),
		...traitAdvancements(id, {
			name: "Saving Throws",
			level: 1,
			key: "saves",
			data: {savingThrowProficiencies: [Object.fromEntries((cls.proficiency || []).map(it => [it, true]))]},
		}).map(it => ({...it, classRestriction: "primary"})),
		...traitAdvancements(id, {
			name: "Starting Proficiencies",
			level: 1,
			key: "start",
			data: {
				armorProficiencies: cls.startingProficiencies?.armor ? [Object.fromEntries(cls.startingProficiencies.armor.filter(it => typeof it === "string").map(it => [Renderer.stripTags(it).toLowerCase(), true]))] : [],
				weaponProficiencies: cls.startingProficiencies?.weapons ? [Object.fromEntries(cls.startingProficiencies.weapons.filter(it => typeof it === "string").map(it => [Renderer.stripTags(it).toLowerCase(), true]))] : [],
				skillProficiencies: cls.startingProficiencies?.skills,
			},
		}).map(it => ({...it, classRestriction: "primary"})),
		...proficiencyAdvancements(id, planned),
	];

	const doc = {
		_id: id,
		name: cls.name,
		type: "class",
		folder,
		system: {
			description: {value: classTable(ctx, cls), chat: ""},
			identifier: ctx.identifier(cls.name),
			source: ctx.sourceField(cls, {rules}),
			levels: 1,
			hd: {denomination: `d${cls.hd?.faces ?? 8}`, spent: 0, additional: ""},
			spellcasting: {progression: CASTER_PROGRESSION[cls.casterProgression] ?? "none", ability: cls.spellcastingAbility ?? ""},
			primaryAbility: {value: [], all: true},
			advancement,
			startingEquipment: [],
			wealth: "",
		},
		effects: [],
	};
	applyFoundryData(ctx, doc, ctx.foundry.get("class", cls));
	return doc;
}

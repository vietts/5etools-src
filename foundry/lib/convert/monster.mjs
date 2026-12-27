/**
 * Creatures -> dnd5e `npc` actors.
 *
 * Every trait/action becomes an embedded `feat` item. Attacks and saving throws are read
 * from the stat block tags ({@atk}, {@hit}, {@damage}, {@dc}) and become activities.
 */
import {makeId} from "../ids.mjs";
import {applyFoundryData} from "../foundry-data.mjs";
import {ABILITIES, activitiesObject, activity, cleanFormula, damagePart, findDamage, SIZES} from "./common.mjs";
import {tokenize} from "../html.mjs";

const SKILLS = {
	"acrobatics": ["acr", "dex"],
	"animal handling": ["ani", "wis"],
	"arcana": ["arc", "int"],
	"athletics": ["ath", "str"],
	"deception": ["dec", "cha"],
	"history": ["his", "int"],
	"insight": ["ins", "wis"],
	"intimidation": ["itm", "cha"],
	"investigation": ["inv", "int"],
	"medicine": ["med", "wis"],
	"nature": ["nat", "int"],
	"perception": ["prc", "wis"],
	"performance": ["prf", "cha"],
	"persuasion": ["per", "cha"],
	"religion": ["rel", "int"],
	"sleight of hand": ["slt", "dex"],
	"stealth": ["ste", "dex"],
	"survival": ["sur", "wis"],
};

const ABILITY_NAMES = {strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha"};

const SECTIONS = [
	["trait", ""],
	["action", "action"],
	["bonus", "bonus"],
	["reaction", "reaction"],
	["legendary", "legendary"],
	["mythic", "mythic"],
];

const TOKEN_SIZE = {tiny: 0.5, sm: 1, med: 1, lg: 2, huge: 3, grg: 4};

const mod = score => Math.floor(((score ?? 10) - 10) / 2);

function firstInt (str) {
	const m = /\d+/.exec(String(str ?? ""));
	return m ? Number(m[0]) : null;
}

function crValue (cr) {
	const raw = typeof cr === "object" ? cr?.cr : cr;
	if (raw == null) return null;
	const n = Parser.crToNumber(raw);
	return n >= 100 ? null : n;
}

function creatureType (type) {
	if (typeof type === "string") return {value: type, subtype: "", swarm: "", custom: ""};
	if (!type) return {value: "", subtype: "", swarm: "", custom: ""};
	const value = typeof type.type === "string" ? type.type : "custom";
	const custom = value === "custom" ? (type.type?.choose || []).join(" or ") : "";
	const subtype = (type.tags || []).map(it => (typeof it === "string" ? it : it.tag)).join(", ");
	return {value, subtype, swarm: type.swarmSize ? SIZES[type.swarmSize] : "", custom};
}

/** List of damage/condition traits: plain strings go in `value`, the rest becomes text. */
function traitList (list, key) {
	const value = [];
	const custom = [];
	const walk = arr => {
		for (const it of arr || []) {
			if (typeof it === "string") value.push(it);
			else if (it?.special) custom.push(it.special);
			else if (it?.[key]) {
				const inner = it[key].filter(x => typeof x === "string");
				custom.push(`${[it.preNote, inner.join(", "), it.note].filter(Boolean).join(" ")}`);
			}
		}
	};
	walk(list);
	return {value: [...new Set(value)], custom: custom.map(it => Renderer.stripTags(it)).join("; ")};
}

function senses (list) {
	const out = {darkvision: null, blindsight: null, tremorsense: null, truesight: null, units: "ft", special: ""};
	const special = [];
	for (const s of list || []) {
		const txt = Renderer.stripTags(s);
		const m = /^(darkvision|blindsight|tremorsense|truesight)\s+(\d+)\s*ft\.?(.*)$/i.exec(txt);
		if (m) {
			out[m[1].toLowerCase()] = Number(m[2]);
			if (m[3].trim()) special.push(txt);
		} else special.push(txt);
	}
	out.special = special.join(", ");
	return out;
}

function movement (speed) {
	const out = {walk: 0, fly: null, swim: null, climb: null, burrow: null, hover: false, units: "ft"};
	if (typeof speed === "number") out.walk = speed;
	for (const k of ["walk", "fly", "swim", "climb", "burrow"]) {
		const v = speed?.[k];
		if (typeof v === "number") out[k] = v;
		else if (v?.number) out[k] = v.number;
	}
	out.hover = !!speed?.canHover;
	return out;
}

function armorClass (ac) {
	const first = (ac || [])[0];
	if (typeof first === "number") return {flat: first, calc: "flat"};
	if (!first) return {flat: 10, calc: "flat"};
	const value = first.ac ?? firstInt(first.special) ?? 10;
	const natural = (first.from || []).some(it => /natural armor/i.test(it)) || /natural armor/i.test(first.special || "");
	return {flat: value, calc: natural ? "natural" : "flat"};
}

/* -------------------------------------------- */
/*  Embedded items                              */
/* -------------------------------------------- */

function textOf (entries) {
	return JSON.stringify(entries || []);
}

/**
 * "+ summonSpellLevel" in the stat blocks of summoned creatures: the summon activity adds it
 * as a damage bonus (see foundry-data.mjs), so it is taken out of the creature's formula.
 */
function stripSummonLevel (formula) {
	return formula.replace(/\+\s*summonSpellLevel/g, "");
}

function attackActivity (itemId, entries) {
	const first = (entries || []).find(it => typeof it === "string") || "";
	const tokens = tokenize(first);
	const atk = tokens.find(t => t.tag === "atk" || t.tag === "atkr");
	if (!atk) return null;

	const hit = tokens.find(t => t.tag === "hit");
	// {@atk mw}, {@atk rw}, {@atk mw,rw}, {@atkr m}...: ranged only if there is no "m"
	const kinds = atk.body.toLowerCase();
	const isRanged = kinds.includes("r") && !kinds.includes("m");
	const parts = findDamage([first]).map(d => damagePart(stripSummonLevel(d.formula), [d.type]));

	return activity(itemId, "attack", "attack", {
		activation: {type: "", value: null, condition: "", override: false},
		attack: {
			ability: "",
			bonus: hit ? String(Number(hit.body)) : "",
			critical: {threshold: null},
			flat: !!hit,
			type: {value: isRanged ? "ranged" : "melee", classification: "weapon"},
		},
		damage: {critical: {bonus: ""}, includeBase: false, parts},
	});
}

function saveActivity (itemId, entries) {
	const txt = textOf(entries);
	const dc = /\{@dc (\d+)/.exec(txt);
	const abil = /\{@actSave (\w{3})/.exec(txt)?.[1] ??
		ABILITY_NAMES[/\b(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/i.exec(txt)?.[1]?.toLowerCase()];
	if (!abil) return null;
	const parts = findDamage(entries).slice(0, 1).map(d => damagePart(stripSummonLevel(d.formula), [d.type]));
	return activity(itemId, "save", "save", {
		save: {
			ability: [abil],
			dc: dc ? {calculation: "", formula: dc[1]} : {calculation: "spellcasting", formula: ""},
		},
		damage: {onSave: /half as much damage/i.test(txt) ? "half" : "none", parts},
	});
}

function usesFromName (name) {
	const recharge = /\{@recharge(?: (\d))?\}/.exec(name);
	if (recharge) return {max: "1", spent: 0, recovery: [{period: "recharge", formula: recharge[1] || "6", type: "recoverAll"}]};
	const perDay = /\((\d+)\/Day(?:[^)]*)\)/i.exec(name);
	if (perDay) return {max: perDay[1], spent: 0, recovery: [{period: "day", type: "recoverAll"}]};
	return {max: "", spent: 0, recovery: []};
}

function featureItem (ctx, actorId, key, {name, entries, activationType, activationValue = null}) {
	const itemId = makeId(actorId, "item", key);
	const acts = [attackActivity(itemId, entries) ?? saveActivity(itemId, entries)].filter(Boolean);
	if (!acts.length && activationType) acts.push(activity(itemId, "utility", "utility", {}));
	acts.forEach(a => { a.activation = {type: activationType, value: activationType ? (activationValue ?? 1) : null, condition: "", override: false}; });

	return {
		_id: itemId,
		name: Renderer.stripTags(name).trim(),
		type: "feat",
		img: null,
		system: {
			description: {value: ctx.html.render(entries), chat: ""},
			identifier: ctx.identifier(Renderer.stripTags(name)),
			source: {book: "", page: "", custom: "", license: "", rules: "2014", revision: 1},
			type: {value: "monster", subtype: ""},
			requirements: "",
			properties: [],
			activities: activitiesObject(acts),
			uses: usesFromName(name),
			advancement: [],
			enchant: {},
			prerequisites: {level: null, repeatable: false},
		},
		effects: [],
		folder: null,
		sort: 0,
		flags: {},
		ownership: {default: 0},
	};
}

function spellcastingEntries (sc) {
	const out = [...(sc.headerEntries || [])];
	const list = [];
	const join = arr => arr.map(it => (typeof it === "string" ? it : it.entry || "")).join(", ");
	if (sc.will) list.push(`At will: ${join(sc.will)}`);
	for (const [k, arr] of Object.entries(sc.daily || {})) list.push(`${k.replace("e", "")}/day${k.endsWith("e") ? " each" : ""}: ${join(arr)}`);
	for (const [lvl, data] of Object.entries(sc.spells || {})) {
		const label = lvl === "0" ? "Cantrips (at will)" : `${Parser.getOrdinalForm(lvl)} level${data.slots ? ` (${data.slots} slots)` : ""}`;
		list.push(`${label}: ${join(data.spells || [])}`);
	}
	if (list.length) out.push({type: "list", style: "list-hang-notitle", items: list});
	out.push(...(sc.footerEntries || []));
	return out;
}

/* -------------------------------------------- */

/**
 * Initiative on top of the Dexterity modifier, which Foundry adds as `init.bonus`. The total comes from the
 * site (proficiency in 2024 stat blocks, or a flat modifier).
 */
function initiativeBonus (m) {
	if (m.initiative == null) return "";
	const total = Renderer.monster.getInitiativeBonusNumber({mon: m});
	const bonus = total == null ? 0 : total - mod(m.dex);
	return bonus ? String(bonus) : "";
}

export function convertMonster (ctx, {id, ent: m, folder = null}) {
	const cr = crValue(m.cr);
	const pb = cr != null ? Parser.crToPb(String(m.cr?.cr ?? m.cr)) : 2;
	const size = SIZES[(m.size || ["M"])[0]] ?? "med";

	const abilities = Object.fromEntries(ABILITIES.map(ab => [ab, {value: m[ab] ?? 10, proficient: m.save?.[ab] ? 1 : 0, bonuses: {check: "", save: ""}}]));

	const skills = {};
	for (const [name, val] of Object.entries(m.skill || {})) {
		const meta = SKILLS[name];
		if (!meta) continue;
		const bonus = parseInt(val, 10);
		const prof = Math.round((bonus - mod(m[meta[1]])) / (pb || 2));
		skills[meta[0]] = {value: Math.max(0, Math.min(2, prof)), ability: meta[1]};
	}

	const hp = m.hp?.average ?? firstInt(m.hp?.special) ?? 1;
	const items = [];
	for (const [prop, activationType] of SECTIONS) {
		(m[prop] || []).forEach((it, i) => {
			if (!it?.name) return;
			const cost = /\(Costs (\d+) Actions\)/i.exec(it.name);
			items.push(featureItem(ctx, id, `${prop}-${i}`, {
				name: it.name,
				entries: it.entries,
				activationType,
				activationValue: cost ? Number(cost[1]) : null,
			}));
		});
	}
	// 2024 stat blocks list Spellcasting under Actions, Bonus Actions, Reactions or Legendary Actions (`displayAs`)
	(m.spellcasting || []).forEach((sc, i) => {
		const activationType = SECTIONS.find(([prop]) => prop === sc.displayAs)?.[1] ?? "";
		items.push(featureItem(ctx, id, `spellcasting-${i}`, {name: sc.name || "Spellcasting", entries: spellcastingEntries(sc), activationType}));
	});

	const legRes = /Legendary Resistance \((\d+)\/Day/i.exec(textOf(m.trait));
	const summonNote = m.summonedBySpell || m.summonedByClass
		? `<p><em>Summoned by ${ctx.html.text(m.summonedBySpell ? `{@spell ${m.summonedBySpell}}` : `{@class ${m.summonedByClass}}`)}.</em></p>`
		: "";
	const statNotes = [m.ac?.[0]?.special && `AC: ${m.ac[0].special}`, m.hp?.special && `HP: ${m.hp.special}`].filter(Boolean);

	const doc = {
		_id: id,
		name: m.name,
		type: "npc",
		folder,
		img: null,
		system: {
			abilities,
			attributes: {
				ac: {...armorClass(m.ac), formula: ""},
				hp: {value: hp, max: hp, temp: 0, tempmax: 0, formula: m.hp?.formula ? cleanFormula(m.hp.formula) : ""},
				movement: movement(m.speed),
				senses: senses(m.senses),
				spellcasting: m.spellcasting?.[0]?.ability ?? "",
				init: {ability: "", bonus: initiativeBonus(m)},
			},
			details: {
				cr,
				type: creatureType(m.type),
				alignment: m.alignment ? Parser.alignmentListToFull(m.alignment) : "",
				source: ctx.sourceField(m),
				biography: {value: summonNote + statNotes.map(it => `<p>${ctx.html.text(it)}</p>`).join("") + ctx.html.render(m.entries || []), public: ""},
				environment: (m.environment || []).join(", "),
			},
			traits: {
				size,
				di: traitList(m.immune, "immune"),
				dr: traitList(m.resist, "resist"),
				dv: traitList(m.vulnerable, "vulnerable"),
				ci: traitList(m.conditionImmune, "conditionImmune"),
				languages: {value: [], custom: (m.languages || []).map(it => Renderer.stripTags(it)).join("; ")},
			},
			skills,
			resources: {
				legact: {value: m.legendary ? (m.legendaryActions ?? 3) : 0, max: m.legendary ? (m.legendaryActions ?? 3) : 0},
				legres: {value: legRes ? Number(legRes[1]) : 0, max: legRes ? Number(legRes[1]) : 0},
				lair: {value: false, initiative: null},
			},
		},
		items,
		effects: [],
		prototypeToken: {
			name: m.name,
			displayName: 20,
			actorLink: false,
			disposition: m.summonedBySpell || m.summonedByClass ? 1 : -1,
			width: TOKEN_SIZE[size] ?? 1,
			height: TOKEN_SIZE[size] ?? 1,
			bar1: {attribute: "attributes.hp"},
		},
	};
	if (!doc.img) delete doc.img;
	items.forEach(it => { if (!it.img) delete it.img; });

	applyFoundryData(ctx, doc, ctx.foundry.get("monster", m), {isActor: true});
	return doc;
}

/**
 * Helpers shared by the converters: dnd5e activities, damage, uses, feat items.
 */
import {makeId} from "../ids.mjs";
import {tokenize, splitPipes, DAMAGE_TYPES} from "../html.mjs";

export const DAMAGE_TYPE_CODES = {
	A: "acid",
	B: "bludgeoning",
	C: "cold",
	F: "fire",
	O: "force",
	L: "lightning",
	N: "necrotic",
	P: "piercing",
	I: "poison",
	Y: "psychic",
	R: "radiant",
	S: "slashing",
	T: "thunder",
};

export const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];

export const SIZES = {T: "tiny", S: "sm", M: "med", L: "lg", H: "huge", G: "grg"};

/** "1d6 + 3" -> {number: 1, denomination: 6, bonus: "3"}; otherwise a custom formula. */
/**
 * A 5etools formula in a form Foundry can roll: no spaces, "÷" and "×" as operators,
 * "PB" (proficiency bonus, in the stat blocks of summoned creatures) as @prof.
 */
export function cleanFormula (formula) {
	return String(formula ?? "")
		.replace(/\s+/g, "")
		.replace(/÷/g, "/")
		.replace(/×/g, "*")
		.replace(/\bPB\b/g, "@prof");
}

const ROLLABLE = /^[\d+\-*/()d@a-z._]+$/i;

export function damagePart (formula, types = [], {scaling = null} = {}) {
	const clean = cleanFormula(formula);
	const m = /^(\d+)d(\d+)(?:([+-])(\d+))?$/i.exec(clean);
	const part = {
		number: null,
		denomination: null,
		bonus: "",
		types: types.filter(Boolean),
		custom: {enabled: false, formula: ""},
		scaling: {mode: "", number: null, formula: ""},
	};
	if (!clean) return part;
	if (m) {
		part.number = Number(m[1]);
		part.denomination = Number(m[2]);
		if (m[3]) part.bonus = m[3] === "-" ? `-${m[4]}` : m[4];
	} else if (/^\d+$/.test(clean)) {
		part.bonus = clean;
	} else {
		part.custom = {enabled: true, formula: clean};
	}
	if (scaling) part.scaling = {mode: "whole", number: scaling, formula: ""};
	return part;
}

/**
 * Finds `{@damage X}` in the text with the type named right after ("{@damage 2d6} fire damage").
 * @return {{formula: string, type: string|null}[]}
 */
export function findDamage (entries) {
	const out = [];
	const walk = node => {
		if (typeof node === "string") {
			const tokens = tokenize(node);
			tokens.forEach((tok, i) => {
				if (tok.tag !== "damage") return;
				const next = tokens[i + 1]?.text ?? "";
				const m = new RegExp(`^\\)?\\s+(${DAMAGE_TYPES.join("|")})\\b`, "i").exec(next);
				out.push({formula: splitPipes(tok.body)[0], type: m ? m[1].toLowerCase() : null});
			});
		} else if (Array.isArray(node)) {
			node.forEach(walk);
		} else if (node && typeof node === "object") {
			Object.values(node).forEach(walk);
		}
	};
	walk(entries);
	return out;
}

/** dnd5e activity with the minimum fields; the system fills in the rest with defaults. */
export function activity (docId, key, type, data = {}) {
	return {
		_id: makeId(docId, "activity", key),
		type,
		name: "",
		sort: 0,
		...data,
	};
}

export function activitiesObject (list) {
	return Object.fromEntries(list.map(it => [it._id, it]));
}

const RECHARGE_PERIOD = {
	dawn: "dawn",
	dusk: "dusk",
	midnight: "day",
	restLong: "lr",
	restShort: "sr",
	special: null,
};

/** Charges of an item (`charges`, `recharge`, `rechargeAmount`) -> `system.uses`. */
export function itemUses (ent) {
	if (!ent.charges) return null;
	const period = RECHARGE_PERIOD[ent.recharge];
	const recovery = [];
	if (period) {
		// rechargeAmount is a number or a roll; anything else (e.g. "remove") is not a formula: recover all
		const amount = ent.rechargeAmount != null ? cleanFormula(Renderer.stripTags(String(ent.rechargeAmount))) : null;
		recovery.push(amount && amount !== String(ent.charges) && ROLLABLE.test(amount)
			? {period, type: "formula", formula: amount}
			: {period, type: "recoverAll"});
	}
	// Sometimes the maximum is a roll ("{@dice 1d6 + 1}"): dnd5e takes a formula
	return {max: chargesMax(ent), spent: 0, recovery};
}

/** Maximum charges as a formula: sometimes it is a roll ("{@dice 1d6 + 1}"). */
export function chargesMax (ent) {
	return cleanFormula(Renderer.stripTags(String(ent.charges)));
}

/** Active Effect for items and features. */
export function effect (docId, key, {name, changes, transfer = true, img = null}) {
	return {
		_id: makeId(docId, "effect", key),
		name,
		img: img || "icons/svg/aura.svg",
		type: "base",
		system: {},
		changes: changes.map(ch => ({priority: null, ...ch, value: String(ch.value)})),
		disabled: false,
		duration: {startTime: null, seconds: null, combat: null, rounds: null, turns: null, startRound: null, startTurn: null},
		description: "",
		origin: null,
		transfer,
		statuses: [],
		tint: "#ffffff",
		flags: {},
	};
}

export const EFFECT_MODE = {CUSTOM: 0, MULTIPLY: 1, ADD: 2, DOWNGRADE: 3, UPGRADE: 4, OVERRIDE: 5};

/** Removes the "{@i 3rd-level Path of Wild Magic feature}" line: in Foundry the level is already in the requirements. */
export function stripFeatureHeader (entries) {
	return (entries || []).filter(it => !(typeof it === "string" && /^\{@i [^{}]*\bfeature\}$/.test(it.trim())));
}

/**
 * Generic `feat` item (feats, options, class and subclass features).
 */
export function featItem (ctx, {id, ent, name = ent.name, entries, typeValue = "feat", subtype = "", requirements = "", rules = "2014", prerequisites = {}}) {
	return {
		_id: id,
		name,
		type: "feat",
		system: {
			description: {value: ctx.html.render(entries ?? ent.entries), chat: ""},
			identifier: ctx.identifier(name),
			source: ctx.sourceField(ent, {rules}),
			type: {value: typeValue, subtype},
			requirements,
			prerequisites: {level: null, repeatable: false, ...prerequisites},
			properties: [],
			activities: {},
			uses: {max: "", spent: 0, recovery: []},
			advancement: [],
			enchant: {},
		},
		effects: [],
		folder: null,
		flags: {},
	};
}

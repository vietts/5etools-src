/**
 * Spells -> dnd5e `spell` items.
 *
 * Activities come from foundry.json when present; otherwise they are deduced from the data:
 * spell attack, saving throw, damage, or a plain "utility" activity.
 */
import {applyFoundryData} from "../foundry-data.mjs";
import {activity, activitiesObject, damagePart, findDamage} from "./common.mjs";
import {splitPipes, tokenize} from "../html.mjs";

const SCHOOLS = {A: "abj", C: "con", D: "div", E: "enc", V: "evo", I: "ill", N: "nec", T: "trs"};

const TIME_UNITS = {action: "action", bonus: "bonus", reaction: "reaction", minute: "minute", hour: "hour", round: "round"};

const DURATION_UNITS = {round: "round", minute: "minute", hour: "hour", day: "day", turn: "turn", year: "year"};

const TEMPLATE_TYPES = {
	cone: "cone",
	line: "line",
	cube: "cube",
	sphere: "sphere",
	radius: "radius",
	emanation: "radius",
	hemisphere: "sphere",
	cylinder: "cylinder",
};

function activation (time) {
	const t = time?.[0];
	if (!t) return {type: "", value: null, condition: ""};
	return {
		type: TIME_UNITS[t.unit] ?? "special",
		value: t.number ?? 1,
		condition: t.condition ? Renderer.stripTags(t.condition) : "",
	};
}

function distance (dist) {
	switch (dist?.type) {
		case "feet": return {value: String(dist.amount), units: "ft"};
		case "miles": return {value: String(dist.amount), units: "mi"};
		case "self": return {value: "", units: "self"};
		case "touch": return {value: "", units: "touch"};
		case "unlimited": return {value: "", units: "any"};
		case "sight": return {value: "", units: "spec", special: "Sight"};
		default: return {value: "", units: "spec"};
	}
}

function rangeAndTemplate (range) {
	const tpl = TEMPLATE_TYPES[range?.type];
	if (tpl) {
		const d = range.distance || {};
		const size = d.type === "miles" ? d.amount * 5280 : d.amount;
		return {
			range: {value: "", units: "self", special: ""},
			template: {count: "", contiguous: false, type: tpl, size: size != null ? String(size) : "", width: "", height: "", units: "ft"},
		};
	}
	if (range?.type === "point") return {range: {special: "", ...distance(range.distance)}, template: null};
	return {range: {value: "", units: "spec", special: ""}, template: null};
}

function duration (dur) {
	const d = dur?.[0];
	switch (d?.type) {
		case "instant": return {value: "", units: "inst"};
		case "timed": {
			let {type, amount} = d.duration;
			if (type === "week") { type = "day"; amount *= 7; }
			return {value: String(amount), units: DURATION_UNITS[type] ?? "spec"};
		}
		case "permanent": return {value: "", units: "perm"};
		default: return {value: "", units: "spec"};
	}
}

/** Extra dice per slot level, from `{@scaledamage 2d8|1-9|1d8}` in entriesHigherLevel. */
function upcastScaling (sp, baseFormula) {
	for (const str of JSON.stringify(sp.entriesHigherLevel || []).match(/\{@scale(?:damage|dice) [^}]+\}/g) || []) {
		const tok = tokenize(str)[0];
		const [base, , step] = splitPipes(tok.body);
		if (base?.replace(/\s+/g, "") !== baseFormula.replace(/\s+/g, "")) continue;
		const m = /^(\d+)d(\d+)$/.exec(step?.replace(/\s+/g, "") ?? "");
		const mb = /^\d+d(\d+)/.exec(base.replace(/\s+/g, ""));
		if (m && mb && m[2] === mb[1]) return Number(m[1]);
	}
	return null;
}

function buildActivities (sp, docId) {
	const damages = findDamage(sp.entries);
	const parts = [];
	if (damages.length) {
		const first = damages[0];
		const type = first.type ?? (sp.damageInflict?.length === 1 ? sp.damageInflict[0] : null);
		const scaling = sp.level === 0 && sp.scalingLevelDice ? 1 : upcastScaling(sp, first.formula);
		parts.push(damagePart(first.formula, [type], {scaling}));
	}

	if (sp.spellAttack?.length) {
		const kind = sp.spellAttack[0] === "M" ? "melee" : "ranged";
		return [activity(docId, "attack", "attack", {
			attack: {ability: "", bonus: "", critical: {threshold: null}, flat: false, type: {value: kind, classification: "spell"}},
			damage: {critical: {bonus: ""}, includeBase: true, parts},
		})];
	}

	if (sp.savingThrow?.length) {
		const half = /half as much damage/i.test(JSON.stringify(sp.entries));
		return [activity(docId, "save", "save", {
			save: {ability: sp.savingThrow.map(it => it.slice(0, 3)), dc: {calculation: "spellcasting", formula: ""}},
			damage: {onSave: half ? "half" : "none", parts},
		})];
	}

	if (parts.length) {
		return [activity(docId, "damage", "damage", {damage: {critical: {allow: false}, parts}})];
	}

	return [activity(docId, "utility", "utility", {roll: {formula: "", name: "", prompt: false, visible: false}})];
}

function classesLine (sp) {
	const names = [...new Set([...(sp.classes?.fromClassList || []), ...(sp.classes?.fromClassListVariant || [])].map(it => it.name))].sort();
	return names.length ? `<p><strong>Classes:</strong> ${names.join(", ")}</p>` : "";
}

export function convertSpell (ctx, {pack, id, ent: sp, folder}) {
	const {range, template} = rangeAndTemplate(sp.range);
	const dur = duration(sp.duration);

	const properties = [];
	if (sp.components?.v) properties.push("vocal");
	if (sp.components?.s) properties.push("somatic");
	if (sp.components?.m) properties.push("material");
	if (sp.duration?.some(it => it.concentration)) properties.push("concentration");
	if (sp.meta?.ritual) properties.push("ritual");

	const m = sp.components?.m;
	const materials = {
		value: typeof m === "string" ? m : (m?.text ?? ""),
		consumed: !!m?.consume,
		cost: m?.cost ? m.cost / 100 : 0,
		supply: 0,
	};

	const higher = sp.entriesHigherLevel ? ctx.html.render(sp.entriesHigherLevel) : "";

	const doc = {
		_id: id,
		name: sp.name,
		type: "spell",
		folder,
		system: {
			description: {value: ctx.html.render(sp.entries) + higher + classesLine(sp), chat: ""},
			identifier: ctx.identifier(sp.name),
			source: ctx.sourceField(sp),
			activation: activation(sp.time),
			duration: dur,
			range,
			target: {
				affects: {count: "", type: "", choice: false, special: ""},
				template: template ?? {count: "", contiguous: false, type: "", size: "", width: "", height: "", units: "ft"},
			},
			level: sp.level,
			school: SCHOOLS[sp.school] ?? "",
			properties,
			materials,
			method: "spell",
			prepared: 0,
			uses: {max: "", spent: 0, recovery: []},
			activities: {},
		},
		effects: [],
	};

	doc.system.activities = activitiesObject(buildActivities(sp, id));
	applyFoundryData(ctx, doc, ctx.foundry.get("spell", sp));

	return doc;
}

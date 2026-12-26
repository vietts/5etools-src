/**
 * Data from the `foundry*.json` files: additions for the dnd5e system (activities,
 * effects, advancement, system fragments), keyed by the same identity as the entries.
 * See docs/architettura-dati.md, section 9.
 */
import fs from "node:fs";
import path from "node:path";
import {makeId} from "./ids.mjs";

const KEYS = {
	subclass: ["shortName", "className", "classSource", "source"],
	classFeature: ["name", "className", "classSource", "level", "source"],
	subclassFeature: ["name", "className", "classSource", "subclassShortName", "subclassSource", "level", "source"],
	raceFeature: ["name", "raceName", "raceSource", "source"],
};

// CONST.ACTIVE_EFFECT_MODES
const EFFECT_MODES = {CUSTOM: 0, MULTIPLY: 1, ADD: 2, DOWNGRADE: 3, UPGRADE: 4, OVERRIDE: 5};

function keyOf (prop, ent, {skip = []} = {}) {
	return (KEYS[prop] || ["name", "source"])
		.filter(k => !skip.includes(k))
		.map(k => String(ent[k] ?? "").toLowerCase())
		.join("|");
}

function listFoundryFiles () {
	const out = [];
	const walk = dir => {
		for (const name of fs.readdirSync(dir)) {
			const full = path.join(dir, name);
			if (fs.statSync(full).isDirectory()) {
				if (name !== "generated") walk(full);
			} else if (/^foundry.*\.json$/.test(name)) out.push(full);
		}
	};
	walk("data");
	return out;
}

/** `{"uses.max": "@prof"}` -> `{uses: {max: "@prof"}}` */
export function expandDotted (obj) {
	const out = {};
	for (const [k, v] of Object.entries(obj || {})) {
		const parts = k.split(".");
		let cur = out;
		parts.slice(0, -1).forEach(p => { cur = (cur[p] ??= {}); });
		cur[parts.at(-1)] = v;
	}
	return out;
}

export function mergeDeep (target, src) {
	for (const [k, v] of Object.entries(src || {})) {
		if (v && typeof v === "object" && !Array.isArray(v) && target[k] && typeof target[k] === "object" && !Array.isArray(target[k])) {
			mergeDeep(target[k], v);
		} else {
			target[k] = structuredClone(v);
		}
	}
	return target;
}

export class FoundryData {
	constructor () {
		this._index = {};
		for (const file of listFoundryFiles()) {
			const json = JSON.parse(fs.readFileSync(file, "utf8"));
			for (const [prop, arr] of Object.entries(json)) {
				if (prop.startsWith("_") || !Array.isArray(arr)) continue;
				const byKey = (this._index[prop] ??= {});
				for (const ent of arr) byKey[keyOf(prop, ent)] ??= ent;
			}
		}
	}

	/**
	 * Additions for an entry. Subclasses adapted to the 2024 classes, and their features,
	 * fall back to the data written for the 2014 class.
	 */
	get (prop, ent) {
		const byKey = this._index[prop];
		if (!byKey) return null;
		const hit = byKey[keyOf(prop, ent)];
		if (hit) return hit;
		if (!["subclass", "subclassFeature", "classFeature"].includes(prop)) return null;
		const want = keyOf(prop, ent, {skip: ["classSource"]});
		return Object.values(byKey).find(it => keyOf(prop, it, {skip: ["classSource"]}) === want) || null;
	}
}

/**
 * Applies the additions to a Foundry document already built.
 *
 * @param {object} ctx      Build context (see context.mjs).
 * @param {object} doc      Foundry document (Item or Actor).
 * @param {object} extra    Entry from foundry*.json.
 * @param {object} [opts]
 * @param {boolean} [opts.isActor]
 */
export function applyFoundryData (ctx, doc, extra, {isActor = false} = {}) {
	if (!extra) return;

	if (extra.type && !isActor) doc.type = extra.type;

	if (extra.system) mergeDeep(doc.system, resolveRefs(ctx, expandDotted(extra.system), doc));

	// Effects first: activities refer to them by foundryId
	const effectIds = {};
	if (extra.effects?.length) {
		const activityEffectIds = new Set();
		(extra.activities || []).forEach(act => collectEffectRefs(act.effects, activityEffectIds));

		const handMade = extra.effects.map((eff, i) => {
			const _id = makeId(doc._id, "effect", eff.foundryId || i);
			if (eff.foundryId) effectIds[eff.foundryId] = _id;
			return convertEffect(ctx, doc, eff, {_id, isActivityEffect: activityEffectIds.has(eff.foundryId)});
		});
		// The effects built from the entry's fields (spell bonus, resistances...) stay, minus the
		// changes that the hand-made effects already make
		const handMadeKeys = new Set(handMade.flatMap(eff => eff.changes.map(ch => ch.key)));
		const generated = (doc.effects || [])
			.map(eff => ({...eff, changes: eff.changes.filter(ch => !handMadeKeys.has(ch.key))}))
			.filter(eff => eff.changes.length);
		doc.effects = [...generated, ...handMade];
	}

	if (extra.activities?.length && !isActor) {
		const activities = {};
		extra.activities.forEach((act, i) => {
			const _id = makeId(doc._id, "activity", act.foundryId || i);
			activities[_id] = convertActivity(ctx, doc, act, {_id, effectIds});
		});
		doc.system.activities = activities;
	}

	if (extra.advancement?.length && !isActor) {
		doc.system.advancement ??= [];
		extra.advancement.forEach((adv, i) => {
			doc.system.advancement.push({_id: makeId(doc._id, "advancement-foundry", i), ...resolveRefs(ctx, structuredClone(adv), doc)});
		});
	}

	if (extra.flags) mergeDeep((doc.flags ??= {}), extra.flags);

	if (isActor && extra.prototypeToken) mergeDeep((doc.prototypeToken ??= {}), extra.prototypeToken);
}

function collectEffectRefs (effects, out) {
	(effects || []).forEach(it => {
		if (it.foundryId) out.add(it.foundryId);
		(it.riders?.effect || []).forEach(r => r.foundryId && out.add(r.foundryId));
	});
}

function mapEffectRef (ref, effectIds) {
	const out = {...ref};
	if (out.foundryId) {
		out._id = effectIds[out.foundryId];
		delete out.foundryId;
	}
	if (out.riders?.effect) {
		out.riders = {...out.riders, effect: out.riders.effect.map(r => effectIds[r.foundryId] || r._id).filter(Boolean)};
	}
	return out;
}

function convertActivity (ctx, doc, act, {_id, effectIds}) {
	// A "cast" whose spell is not in this module would point at nothing: keep it as a utility
	// activity named after the spell, so the charges can still be spent from the sheet
	const spellRef = act.type === "cast" && typeof act.spell?.uuid === "string" ? /^@spell\[([^\]]+)\]$/.exec(act.spell.uuid) : null;
	if (spellRef && !ctx.resolveLink("spell", spellRef[1])) {
		const {spell: _, ...rest} = act;
		act = {...rest, type: "utility", name: act.name || `Cast ${Renderer.stripTags(`{@spell ${spellRef[1]}}`).toTitleCase()}`};
	}

	let out = resolveRefs(ctx, structuredClone(act), doc);
	delete out.foundryId;
	out._id = _id;
	if (out.type === "summon") out = summonActivity(ctx, doc, out);
	// In the site's data the description is a note with 5etools tags; dnd5e wants {chatFlavor}
	const note = out.descriptionEntries ?? out.description;
	delete out.descriptionEntries;
	if (typeof note === "string" || Array.isArray(note)) {
		out.description = {chatFlavor: [note].flat().filter(it => typeof it === "string").map(it => Renderer.stripTags(it)).join(" ")};
	}
	if (out.effects) out.effects = out.effects.map(it => mapEffectRef(it, effectIds)).filter(it => it._id);

	// `{prop, uid}` points to an item on the character's sheet: there is no way to resolve it here
	if (out.consumption?.targets) {
		out.consumption.targets = out.consumption.targets.filter(t => {
			if (t.target && typeof t.target === "object") {
				ctx.warn(`${doc.name}: consumption of "${t.target.uid}" removed (refers to another item on the sheet)`);
				return false;
			}
			return true;
		});
	}
	return out;
}

/**
 * Summon activity: profiles whose creature is not in the module are dropped (with none left
 * the activity becomes a utility one). Creatures summoned by a spell use the caster's attack,
 * save DC and proficiency, and add the spell level to their damage when their stat block
 * says "+ summonSpellLevel".
 */
function summonActivity (ctx, doc, act) {
	const profiles = (act.profiles || []).filter(p => p.uuid);
	if (!profiles.length) {
		ctx.warn(`${doc.name}: summon activity without creatures in the module, kept as a utility activity`);
		const {profiles: _p, bonuses: _b, match: _m, creatureSizes: _s, creatureTypes: _t, summon: _su, ...rest} = act;
		return {...rest, type: "utility", name: act.name || "Summon"};
	}
	const infos = profiles.map(p => ctx.summonInfo?.get(p.uuid)).filter(Boolean);
	const out = {...act, profiles};
	if (infos.some(it => it.summoned)) out.match = {attacks: true, proficiency: true, saves: true, ...out.match};
	const level = doc.type === "spell" ? "@item.level" : null;
	if (level) {
		out.bonuses = {...out.bonuses};
		if (infos.some(it => it.attackLevel)) out.bonuses.attackDamage ||= level;
		if (infos.some(it => it.saveLevel)) out.bonuses.saveDamage ||= level;
	}
	return out;
}

function convertEffect (ctx, doc, eff, {_id, isActivityEffect}) {
	const out = resolveRefs(ctx, structuredClone(eff), doc);
	delete out.foundryId;
	out._id = _id;
	out.name ??= doc.name;
	out.img ??= doc.img ?? "icons/svg/aura.svg";
	out.transfer ??= !isActivityEffect && out.type !== "enchantment";
	out.disabled ??= false;
	out.changes = (out.changes || []).map(ch => ({
		key: ch.key,
		mode: typeof ch.mode === "number" ? ch.mode : (EFFECT_MODES[String(ch.mode).toUpperCase()] ?? EFFECT_MODES.ADD),
		value: typeof ch.value === "string" ? ch.value : JSON.stringify(ch.value),
		priority: ch.priority ?? null,
	}));
	out.statuses ??= [];
	if (out.descriptionEntries) out.description = ctx.html.render(out.descriptionEntries);
	else if (typeof out.description === "string") out.description = ctx.html.text(out.description);
	delete out.descriptionEntries;
	out.description ??= "";
	out.flags ??= {};
	return out;
}

/**
 * Inside foundry*.json there are 5etools references in Foundry strings, for example
 * `@creature[shadow spirit (fury)|tce]` in summon profiles. A string that is only a
 * reference becomes the bare UUID; inside text it becomes `@UUID[...]{text}`.
 */
function resolveRefs (ctx, obj, doc) {
	const RE = /@(\w+)\[([^\]]+)\]/g;
	const walk = val => {
		if (typeof val === "string") {
			const whole = /^@(\w+)\[([^\]]+)\]$/.exec(val);
			if (whole) {
				const uuid = ctx.resolveLink(whole[1], whole[2]);
				if (!uuid) ctx.warn(`${doc.name}: unresolved reference ${val}`);
				return uuid || "";
			}
			return val.replace(RE, (m, tag, body) => {
				if (tag === "UUID") return m;
				const uuid = ctx.resolveLink(tag, body);
				const label = Renderer.stripTags(`{@${tag} ${body}}`);
				return uuid ? `@UUID[${uuid}]{${label}}` : label;
			});
		}
		if (Array.isArray(val)) return val.map(walk);
		if (val && typeof val === "object") return Object.fromEntries(Object.entries(val).map(([k, v]) => [k, walk(v)]));
		return val;
	};
	return walk(obj);
}

/**
 * Activities that spend an item's charges, read from the text.
 *
 * Recognized forms:
 * - "you can use your reaction and expend 1 charge to deal an extra {@damage 2d6} force damage"
 * - "expend up to 3 of its charges to deal an extra {@damage 1d8} force damage for each charge"
 * - "expend 1 charge to cast {@spell protection from evil and good}"
 * - "{@spell aura of life} (2 charges)", in lists of spells with a cost
 *
 * Every activity consumes the item's uses (`itemUses`). If the text has none of these forms,
 * a generic "Use Charges" activity is created.
 */
import {activity, chargesMax, damagePart, findDamage} from "./common.mjs";

const NUMBERS = {a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6};

const RE_EXPEND = /\bexpends? (up to )?(\d+|an?|one|two|three|four|five|six)(?: of (?:its|the [\w'’ -]+?))? charges?\b/i;
const RE_SPELL_COST = /\{@spell ([^}]+)\} \((\d+) charges?\)/g;
const RE_CAST = /to cast (?:the )?\{@spell ([^}]+)\}/i;

function sentences (str) {
	return str.split(/(?<=[.!?])\s+(?=[A-Z{])/);
}

function activationOf (sentence) {
	if (/\breaction\b/i.test(sentence)) return {type: "reaction", value: 1};
	if (/\bbonus action\b/i.test(sentence)) return {type: "bonus", value: 1};
	if (/\b(?:an|as an|use an|take an) action\b/i.test(sentence)) return {type: "action", value: 1};
	// "If you spend 1 minute studying..."; not "for 1 minute", which is a duration
	const minutes = /\bspend (\d+) minutes?\b/i.exec(sentence);
	if (minutes) return {type: "minute", value: Number(minutes[1])};
	return {type: "special", value: null};
}

function spellName (uid) {
	return Renderer.stripTags(`{@spell ${uid}}`).toTitleCase();
}

/** Short name from the sentence: "...expend 1 charge to replace one of your..." -> "Replace One of Your Prepared…" */
function labelFrom (sentence, matchEnd) {
	const rest = Renderer.stripTags(sentence.slice(matchEnd));
	// "...charge from the instrument and write...", "...of its charges, speak the name..."
	const m = /^\s*(?:from (?:the|its) [\w'’-]+\s*)?,?\s*(?:(?:to|and)\s+)?([a-z][^,.;]+)/i.exec(rest);
	if (!m) return null;
	const words = m[1].trim().split(/\s+/);
	const label = words.slice(0, 5).join(" ") + (words.length > 5 ? "…" : "");
	return label.toTitleCase();
}

function consumption (count, maxScaling = null) {
	return {
		targets: [{type: "itemUses", value: String(count), target: "", scaling: {mode: maxScaling ? "amount" : "", formula: ""}}],
		scaling: {allowed: !!maxScaling, max: maxScaling ? String(maxScaling) : ""},
		spellSlot: false,
	};
}

function castOrUtility (ctx, docId, key, {uid, cost, activation, dc}) {
	const base = {
		name: `Cast ${spellName(uid)}`,
		activation: {...activation, condition: "", override: true},
		consumption: consumption(cost),
	};
	const uuid = ctx.resolveLink("spell", uid);
	if (!uuid) return activity(docId, key, "utility", base);
	return activity(docId, key, "cast", {
		...base,
		spell: {
			uuid,
			level: null,
			properties: ["vocal", "somatic", "material"],
			spellbook: true,
			challenge: {attack: null, save: dc ?? null, override: dc != null},
		},
	});
}

export function chargeActivities (ctx, item, docId) {
	if (!item.charges) return [];

	const out = [];
	const usedNames = new Map();
	const uniqueName = name => {
		const n = (usedNames.get(name) || 0) + 1;
		usedNames.set(name, n);
		return n > 1 ? `${name} (${n})` : name;
	};

	const onSentence = (sentence, parentName) => {
		const dc = /\{@dc (\d+)\}/.exec(sentence)?.[1];

		// List of spells with a cost: "{@spell aura of life} (2 charges)"
		const priced = [...sentence.matchAll(RE_SPELL_COST)];
		if (priced.length) {
			const activation = activationOf(sentence);
			priced.forEach(m => out.push(castOrUtility(ctx, docId, `charge-${out.length}`, {uid: m[1], cost: Number(m[2]), activation, dc: dc ? Number(dc) : null})));
			return;
		}

		const m = RE_EXPEND.exec(sentence);
		if (!m) return;
		const upTo = !!m[1];
		const count = NUMBERS[m[2].toLowerCase()] ?? Number(m[2]);
		const activation = activationOf(sentence);

		const cast = RE_CAST.exec(sentence);
		if (cast) {
			out.push(castOrUtility(ctx, docId, `charge-${out.length}`, {uid: cast[1], cost: upTo ? 1 : count, activation, dc: dc ? Number(dc) : null}));
			return;
		}

		const name = uniqueName(parentName || labelFrom(sentence, m.index + m[0].length) || "Use Charges");
		const base = {
			name,
			activation: {...activation, condition: "", override: true},
			consumption: upTo ? consumption(1, count) : consumption(count),
		};
		const dmg = findDamage([sentence])[0];
		if (dmg) {
			out.push(activity(docId, `charge-${out.length}`, "damage", {
				...base,
				damage: {critical: {allow: false}, parts: [damagePart(dmg.formula, [dmg.type], {scaling: upTo ? 1 : null})]},
			}));
		} else {
			out.push(activity(docId, `charge-${out.length}`, "utility", base));
		}
	};

	const walk = (node, parentName) => {
		if (typeof node === "string") return sentences(node).forEach(s => onSentence(s, parentName));
		if (Array.isArray(node)) return node.forEach(n => walk(n, parentName));
		if (!node || typeof node !== "object") return;
		const name = node.name ? Renderer.stripTags(node.name) : parentName;
		// Tables (e.g. the Teeth of Dahlver-Nar): each row is named after its second cell
		if (node.type === "table") {
			for (const row of node.rows || []) {
				const cells = Array.isArray(row) ? row : (row.row || []);
				const rowName = typeof cells[1] === "string" ? Renderer.stripTags(cells[1]) : name;
				walk(cells, rowName);
			}
			return;
		}
		if (node.entries) walk(node.entries, name);
		if (node.items) walk(node.items, name);
		if (node.entry) walk(node.entry, name);
	};
	walk(item._fullEntries ?? item.entries, null);

	if (!out.length) {
		out.push(activity(docId, "charge-generic", "utility", {
			name: "Use Charges",
			activation: {type: "special", value: null, condition: "", override: true},
			consumption: consumption(1, chargesMax(item)),
		}));
	}
	return out;
}

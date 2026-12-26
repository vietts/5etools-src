/**
 * Converts 5etools `entries` to HTML for Foundry descriptions.
 *
 * Inline tags become:
 * - `{@dice}`, `{@hit}`, `{@d20}`  -> inline roll `[[/r ...]]`
 * - `{@damage}`                    -> dnd5e enricher `[[/damage ...]]`
 * - `{@condition}`                 -> dnd5e enricher `&Reference[...]`
 * - links to entries generated     -> `@UUID[Compendium....]{text}`
 * - everything else                -> plain text, as the site shows it
 */

export const DAMAGE_TYPES = [
	"acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic",
	"piercing", "poison", "psychic", "radiant", "slashing", "thunder",
];

const CONDITIONS = new Set([
	"blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled", "incapacitated",
	"invisible", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious",
]);

/** Tags that point to another entry: the link becomes `@UUID` if that entry is in a compendium. */
const LINK_TAGS = new Set([
	"spell", "item", "creature", "feat", "optfeature", "race", "class", "subclass",
	"classFeature", "subclassFeature", "variantrule", "hazard", "trap", "object", "background",
]);

const STYLE_TAGS = {
	b: "strong",
	bold: "strong",
	i: "em",
	italic: "em",
	u: "u",
	underline: "u",
	s: "s",
	strike: "s",
	s2: "s",
	strikeDouble: "s",
	sup: "sup",
	sub: "sub",
	code: "code",
	kbd: "kbd",
};

const RE_ROLLABLE = /^[\dd+\-*/×x() ]+$/i;

export function escapeHtml (str) {
	return String(str)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

/** Splits a string into text and top-level `{@tag ...}`, respecting nesting. */
export function tokenize (str) {
	const out = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i < str.length; ++i) {
		const ch = str[i];
		if (ch === "{" && (depth || str[i + 1] === "@")) {
			if (depth === 0) {
				if (i > start) out.push({text: str.slice(start, i)});
				start = i;
			}
			depth++;
		} else if (ch === "}" && depth) {
			if (--depth === 0) {
				const raw = str.slice(start, i + 1);
				const m = /^\{@(\w+)\s?([\s\S]*)\}$/.exec(raw);
				out.push({tag: m[1], body: m[2], raw});
				start = i + 1;
			}
		}
	}
	if (start < str.length) out.push({text: str.slice(start)});
	return out;
}

/** Splits on `|` only outside nested tags. */
export function splitPipes (str) {
	const out = [];
	let depth = 0;
	let cur = "";
	for (const ch of str) {
		if (ch === "{") depth++;
		else if (ch === "}") depth--;
		if (ch === "|" && depth === 0) {
			out.push(cur);
			cur = "";
			continue;
		}
		cur += ch;
	}
	out.push(cur);
	return out.map(it => it.trim());
}

function cleanFormula (formula) {
	return formula.replace(/\s+/g, "").replace(/[×x]/g, "*");
}

function punctuate (name) {
	return /[.!?:]$/.test(name) ? name : `${name}.`;
}

export class HtmlRenderer {
	/**
	 * @param {object} opts
	 * @param {(tag: string, body: string) => string|null} [opts.resolveLink] Returns a UUID or null.
	 */
	constructor ({resolveLink = () => null} = {}) {
		this._resolveLink = resolveLink;
	}

	/* -------------------------------------------- */
	/*  Text with tags                              */
	/* -------------------------------------------- */

	text (str) {
		if (str == null) return "";
		const tokens = tokenize(String(str));
		let out = "";
		for (let i = 0; i < tokens.length; ++i) {
			const tok = tokens[i];
			if (tok.text != null) {
				out += escapeHtml(tok.text);
				continue;
			}

			// `{@damage 2d6} fire damage` -> `[[/damage 2d6 fire]] damage`
			if (tok.tag === "damage") {
				const next = tokens[i + 1];
				const m = next?.text != null ? new RegExp(`^\\s+(${DAMAGE_TYPES.join("|")})\\b`, "i").exec(next.text) : null;
				if (m) {
					const formula = cleanFormula(splitPipes(tok.body)[0]);
					if (RE_ROLLABLE.test(formula)) {
						out += `[[/damage ${formula} ${m[1].toLowerCase()}]]`;
						next.text = next.text.slice(m[0].length);
						continue;
					}
				}
			}

			out += this._tag(tok);
		}
		return out;
	}

	_tag ({tag, body, raw}) {
		const parts = splitPipes(body);

		if (STYLE_TAGS[tag]) {
			const el = STYLE_TAGS[tag];
			return `<${el}>${this.text(body)}</${el}>`;
		}

		switch (tag) {
			case "note": return `<em>${this.text(body)}</em>`;

			case "dice":
			case "autodice":
			case "damage": {
				const formula = cleanFormula(parts[0]);
				const label = parts[1];
				if (!RE_ROLLABLE.test(formula)) return escapeHtml(Renderer.stripTags(raw));
				if (tag === "damage" && !label) return `[[/damage ${formula}]]`;
				return `[[/r ${formula}]]${label ? `{${escapeHtml(label)}}` : ""}`;
			}

			case "hit":
			case "d20": {
				const n = Number(parts[0]);
				if (isNaN(n)) return escapeHtml(Renderer.stripTags(raw));
				const signed = n >= 0 ? `+${n}` : `${n}`;
				return `[[/r 1d20${signed}]]{${escapeHtml(parts[1] || signed)}}`;
			}

			case "condition": {
				const name = parts[0].toLowerCase();
				const display = parts[2] || parts[0];
				if (CONDITIONS.has(name) && display.toLowerCase() === name) return `&Reference[${name}]`;
				return escapeHtml(display);
			}
		}

		if (LINK_TAGS.has(tag)) {
			const display = escapeHtml(Renderer.stripTags(raw));
			const uuid = this._resolveLink(tag, body);
			if (uuid) return `@UUID[${uuid}]{${display}}`;
			return tag === "spell" ? `<em>${display}</em>` : display;
		}

		return escapeHtml(Renderer.stripTags(raw));
	}

	/* -------------------------------------------- */
	/*  Entries                                     */
	/* -------------------------------------------- */

	render (entries, depth = 0) {
		if (entries == null) return "";
		if (Array.isArray(entries)) return entries.map(it => this.render(it, depth)).join("");
		return this._entry(entries, depth);
	}

	/** Content without an enclosing `<p>`, for table cells and list items. */
	inline (ent) {
		if (ent == null) return "";
		if (typeof ent === "string") return this.text(ent);
		if (typeof ent === "number") return String(ent);
		if (Array.isArray(ent)) return ent.map(it => this.inline(it)).join(" ");
		if (ent.type === "cell") return this._cellRoll(ent) || this.inline(ent.entry);
		return this.render(ent, 2);
	}

	_entry (ent, depth) {
		if (typeof ent === "string") return `<p>${this.text(ent)}</p>`;
		if (typeof ent === "number") return `<p>${ent}</p>`;

		const type = ent.type ?? (ent.entries ? "entries" : null);
		switch (type) {
			case "section":
				return this._heading(ent.name, depth) + this.render(ent.entries, depth + 1);

			case "entries":
			case "variant":
			case "variantInner":
			case "variantSub":
			case "item":
			case "itemSub":
			case "itemSpell":
			case "options":
			case "flowBlock":
			case "flowchart":
			case "homebrew":
				return this._named(ent, depth);

			case "inset":
			case "insetReadaloud":
				return `<blockquote>${ent.name ? `<h4>${this.text(ent.name)}</h4>` : ""}${this.render(ent.entries, depth + 1)}</blockquote>`;

			case "quote": {
				const by = [ent.by && this.text(ent.by), ent.from && `<em>${this.text(ent.from)}</em>`].filter(Boolean).join(", ");
				return `<blockquote>${this.render(ent.entries, depth + 1)}${by ? `<p>— ${by}</p>` : ""}</blockquote>`;
			}

			case "list": return this._list(ent);
			case "table": return this._table(ent);
			case "tableGroup": return this.render(ent.tables, depth);

			case "abilityDc":
				return `<p><strong>${this.text(ent.name)} save DC</strong> = 8 + your proficiency bonus + your ${this._abilities(ent.attributes)}</p>`;
			case "abilityAttackMod":
				return `<p><strong>${this.text(ent.name)} attack modifier</strong> = your proficiency bonus + your ${this._abilities(ent.attributes)}</p>`;
			case "abilityGeneric":
				return `<p>${ent.name ? `<strong>${this.text(ent.name)}</strong> = ` : ""}${this.text(ent.text)}${ent.attributes ? ` ${this._abilities(ent.attributes)}` : ""}</p>`;

			case "inline":
			case "inlineBlock":
				return `<p>${(ent.entries || []).map(it => this.inline(it)).join("")}</p>`;

			case "link": return `<p>${this.text(ent.text)}</p>`;
			case "hr": return "<hr>";

			case "statblock":
			case "statblockInline": {
				const tag = ent.tag || "creature";
				const body = [ent.name, ent.source].filter(Boolean).join("|");
				const uuid = this._resolveLink(tag, body);
				const label = escapeHtml(ent.displayName || ent.name || ent.data?.name || "");
				return `<p>${uuid ? `@UUID[${uuid}]{${label}}` : `<em>${label}</em>`}</p>`;
			}

			// Images live on the 5etools servers, not in the repo
			case "image":
			case "gallery":
				return "";

			case "refClassFeature":
			case "refSubclassFeature":
			case "refOptionalfeature":
			case "refFeat": {
				const uid = ent.classFeature || ent.subclassFeature || ent.optionalfeature || ent.feat;
				return `<p><em>${escapeHtml(ent.name || uid.split("|")[0])}</em></p>`;
			}
		}

		if (ent.entries) return this._named(ent, depth);
		if (ent.entry) return this.render(ent.entry, depth);
		return "";
	}

	_heading (name, depth) {
		if (!name) return "";
		const lvl = Math.min(3 + depth, 6);
		return `<h${lvl}>${this.text(name)}</h${lvl}>`;
	}

	/** Named block: "run-in" title if the first paragraph is text, otherwise a heading. */
	_named (ent, depth) {
		const children = ent.entries ?? (ent.entry != null ? [ent.entry] : []);
		if (!ent.name) return this.render(children, depth + 1);

		const [first, ...rest] = children;
		const title = `<strong><em>${this.text(punctuate(ent.name))}</em></strong>`;
		if (typeof first === "string") return `<p>${title} ${this.text(first)}</p>${this.render(rest, depth + 1)}`;
		return this._heading(ent.name, depth) + this.render(children, depth + 1);
	}

	_list (ent) {
		const items = (ent.items || []).map(it => {
			if (typeof it === "string") return `<li>${this.text(it)}</li>`;
			if (it.name && (it.entry != null || it.entries)) {
				const body = it.entry != null ? this.inline(it.entry) : this.render(it.entries, 2);
				return `<li><strong>${this.text(punctuate(it.name))}</strong> ${body}</li>`;
			}
			return `<li>${this.inline(it)}</li>`;
		});
		return `<ul>${items.join("")}</ul>`;
	}

	_cellRoll (cell) {
		const roll = cell.roll;
		if (!roll) return null;
		const pad = n => (roll.pad ? String(n).padStart(2, "0") : String(n));
		if (roll.exact != null) return pad(roll.exact);
		if (roll.min != null && roll.max != null) return `${pad(roll.min)}–${pad(roll.max)}`;
		if (roll.min != null) return `${pad(roll.min)}+`;
		return null;
	}

	_table (ent) {
		const head = ent.colLabels?.length
			? `<thead><tr>${ent.colLabels.map(it => `<th>${this.text(it)}</th>`).join("")}</tr></thead>`
			: "";
		const rows = (ent.rows || []).map(row => {
			const cells = Array.isArray(row) ? row : (row.row || []);
			return `<tr>${cells.map(c => `<td>${this.inline(c)}</td>`).join("")}</tr>`;
		});
		const caption = ent.caption ? `<caption>${this.text(ent.caption)}</caption>` : "";
		const intro = ent.intro ? this.render(ent.intro) : "";
		const outro = ent.footnotes ? this.render(ent.footnotes) : (ent.outro ? this.render(ent.outro) : "");
		return `${intro}<table>${caption}${head}<tbody>${rows.join("")}</tbody></table>${outro}`;
	}

	_abilities (attrs = []) {
		const names = attrs.map(it => (it === "spellcasting" ? "spellcasting ability" : Parser.attAbvToFull(it)));
		const joined = names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : names[0];
		return `${joined} modifier`;
	}
}

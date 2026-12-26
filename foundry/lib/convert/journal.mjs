/**
 * Rules, hazards and objects -> JournalEntry, one per entry, with a single text page.
 */
import {makeId} from "../ids.mjs";

function page (docId, name, content) {
	return {
		_id: makeId(docId, "page"),
		name,
		type: "text",
		title: {show: false, level: 1},
		text: {format: 1, content},
		sort: 0,
		ownership: {default: -1},
		flags: {},
		system: {},
	};
}

/** A section of the book (e.g. "Awarding Magic Items"), with its subsections, as one journal entry. */
export function convertBookSection (ctx, {id, section, folder = null}) {
	const entries = section.entries || [];
	return {_id: id, name: section.name, folder, pages: [page(id, section.name, ctx.html.render(entries))], categories: []};
}

export function convertRule (ctx, {id, ent, folder = null}) {
	return {_id: id, name: ent.name, folder, pages: [page(id, ent.name, ctx.html.render(ent.entries))], categories: []};
}

export function convertHazard (ctx, {id, ent, folder = null}) {
	const kind = ent.trapHazType ? Parser.trapHazTypeToFull(ent.trapHazType) : "";
	const html = (kind ? `<p><em>${kind}</em></p>` : "") + ctx.html.render(ent.entries);
	return {_id: id, name: ent.name, folder, pages: [page(id, ent.name, html)], categories: []};
}

export function convertObject (ctx, {id, ent, folder = null}) {
	const stats = [
		ent.ac != null && `<strong>Armor Class</strong> ${typeof ent.ac === "object" ? ent.ac.special ?? ent.ac.ac : ent.ac}`,
		ent.hp != null && `<strong>Hit Points</strong> ${typeof ent.hp === "object" ? ent.hp.special ?? ent.hp.average : ent.hp}`,
		ent.immune?.length && `<strong>Damage Immunities</strong> ${ent.immune.filter(it => typeof it === "string").join(", ")}`,
		ent.conditionImmune?.length && `<strong>Condition Immunities</strong> ${ent.conditionImmune.filter(it => typeof it === "string").join(", ")}`,
	].filter(Boolean).map(it => `<p>${it}</p>`).join("");
	const html = ctx.html.render(ent.entries) + stats + ctx.html.render(ent.actionEntries);
	return {_id: id, name: ent.name, folder, pages: [page(id, ent.name, html)], categories: []};
}

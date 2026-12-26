/**
 * Feats and optional features (invocations, maneuvers, runes, infusions...) -> `feat` items.
 */
import {applyFoundryData} from "../foundry-data.mjs";
import {featItem} from "./common.mjs";

/** featureType 5etools -> class feature subtype in dnd5e. */
const OPTFEATURE_SUBTYPES = {
	"EI": "eldritchInvocation",
	"MM": "metamagic",
	"MV": "maneuver",
	"MV:B": "maneuver",
	"AI": "artificerInfusion",
	"AS": "arcaneShot",
	"AS:V1-UA": "arcaneShot",
	"AS:V2-UA": "arcaneShot",
	"RN": "rune",
	"PB": "pact",
	"ED": "elementalDiscipline",
};

function prerequisiteText (ent) {
	if (!ent.prerequisite) return "";
	return Renderer.utils.prerequisite.getHtml(ent.prerequisite, {isTextOnly: true, isSkipPrefix: true}) || "";
}

function prerequisiteLevel (ent) {
	const levels = (ent.prerequisite || []).map(it => (typeof it.level === "object" ? it.level.level : it.level)).filter(Boolean);
	return levels.length ? Math.min(...levels) : null;
}

/** Ability score increase of a feat, as text in the description (it is not an Advancement in dnd5e). */
function abilityLine (ent) {
	if (!ent.ability) return [];
	try {
		const txt = Renderer.getAbilityData(ent.ability, {isOnlyShort: false}).asText;
		return txt ? [`{@b Ability Score Increase:} ${txt}`] : [];
	} catch {
		return [];
	}
}

export function convertFeat (ctx, {id, ent, folder = null}) {
	const doc = featItem(ctx, {
		id,
		ent,
		entries: [...abilityLine(ent), ...(ent.entries || [])],
		typeValue: "feat",
		subtype: "",
		requirements: prerequisiteText(ent),
		prerequisites: {level: prerequisiteLevel(ent), repeatable: !!ent.repeatable},
	});
	doc.folder = folder;
	applyFoundryData(ctx, doc, ctx.foundry.get("feat", ent));
	return doc;
}

export function convertOptionalFeature (ctx, {id, ent, folder = null}) {
	const types = ent.featureType || [];
	const subtype = types.map(t => OPTFEATURE_SUBTYPES[t] ?? (t.startsWith("FS") ? "fightingStyle" : null)).find(Boolean) ?? "";
	const doc = featItem(ctx, {
		id,
		ent,
		typeValue: "class",
		subtype,
		requirements: prerequisiteText(ent),
		prerequisites: {level: prerequisiteLevel(ent)},
	});
	doc.folder = folder;
	applyFoundryData(ctx, doc, ctx.foundry.get("optionalfeature", ent));
	return doc;
}

/** Folder name for an optional feature, from its featureType. */
export function optionalFeatureGroup (ent) {
	const t = (ent.featureType || [])[0] || "";
	try {
		return Parser.optFeatureTypeToFull(t) || t;
	} catch {
		return t || "Other";
	}
}

/**
 * Species (5etools `race`) -> dnd5e `race` items.
 */
import {makeId} from "../ids.mjs";
import {applyFoundryData} from "../foundry-data.mjs";
import {SIZES} from "./common.mjs";
import {traitAdvancements} from "./class.mjs";

function movement (speed) {
	const out = {walk: null, fly: null, swim: null, climb: null, burrow: null, hover: false, units: "ft"};
	if (typeof speed === "number") out.walk = speed;
	else if (speed && typeof speed === "object") {
		for (const k of ["walk", "fly", "swim", "climb", "burrow"]) {
			const v = speed[k];
			if (typeof v === "number") out[k] = v;
			else if (v === true) out[k] = out.walk;
			else if (v?.number) out[k] = v.number;
		}
		out.hover = !!speed.canHover;
	}
	return out;
}

export function convertRace (ctx, {id, ent: race, folder = null}) {
	const sizes = (race.size || []).map(it => SIZES[it]).filter(Boolean);
	const doc = {
		_id: id,
		name: race.name,
		type: "race",
		folder,
		system: {
			description: {value: ctx.html.render(race.entries), chat: ""},
			identifier: ctx.identifier(race.name),
			source: ctx.sourceField(race),
			type: {value: "humanoid", subtype: "", custom: ""},
			movement: movement(race.speed),
			senses: {darkvision: race.darkvision ?? null, blindsight: null, tremorsense: null, truesight: null, units: "ft", special: ""},
			advancement: [
				...(sizes.length ? [{
					_id: makeId(id, "size"),
					type: "Size",
					title: "Size",
					hint: "",
					configuration: {sizes},
					value: {},
				}] : []),
				...traitAdvancements(id, {
					name: race.name,
					level: 0,
					key: "race",
					data: {
						skillProficiencies: race.skillProficiencies,
						languageProficiencies: race.languageProficiencies,
						toolProficiencies: race.toolProficiencies,
						weaponProficiencies: race.weaponProficiencies,
						armorProficiencies: race.armorProficiencies,
						resist: race.resist,
						immune: race.immune,
						conditionImmune: race.conditionImmune,
					},
				}),
			],
		},
		effects: [],
	};
	applyFoundryData(ctx, doc, ctx.foundry.get("race", race));
	return doc;
}

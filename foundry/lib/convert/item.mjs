/**
 * Items -> dnd5e items (weapon, equipment, consumable, tool, loot, container).
 * The Foundry type is picked with the site's own logic (js/foundry/foundry-utils.js).
 */
import {UtilsFoundryItem} from "../../../js/foundry/foundry-utils.js";
import {applyFoundryData} from "../foundry-data.mjs";
import {activity, activitiesObject, damagePart, effect, itemUses, DAMAGE_TYPE_CODES, EFFECT_MODE} from "./common.mjs";
import {slugify} from "../ids.mjs";
import {chargeActivities} from "./charges.mjs";

const RARITY = {
	"common": "common",
	"uncommon": "uncommon",
	"rare": "rare",
	"very rare": "veryRare",
	"legendary": "legendary",
	"artifact": "artifact",
};

const WEAPON_PROPERTIES = {
	"A": "amm",
	"F": "fin",
	"H": "hvy",
	"L": "lgt",
	"LD": "lod",
	"R": "rch",
	"RLD": "rel",
	"S": "spc",
	"T": "thr",
	"2H": "two",
	"V": "ver",
};

const ARMOR_TYPES = {LA: "light", MA: "medium", HA: "heavy", S: "shield"};

const CONSUMABLE_TYPES = {P: "potion", SC: "scroll", WD: "wand", RD: "rod", A: "ammo", AF: "ammo", FD: "food"};

const TOOL_TYPES = {AT: "art", INS: "music", GS: "game", T: ""};

function abbr (code) {
	return code ? DataUtil.itemType.unpackUid(code).abbreviation : null;
}

function price (copper) {
	if (!copper) return {value: 0, denomination: "gp"};
	if (copper % 100 === 0) return {value: copper / 100, denomination: "gp"};
	if (copper % 10 === 0) return {value: copper / 10, denomination: "sp"};
	return {value: copper, denomination: "cp"};
}

function bonus (str) {
	const n = parseInt(str, 10);
	return isNaN(n) ? null : n;
}

/** Item bonuses that become a transferred Active Effect (active while equipped/attuned). */
function bonusEffects (item, docId, isArmorLike) {
	const changes = [];
	const add = (key, value) => changes.push({key, mode: EFFECT_MODE.ADD, value});
	if (item.bonusSpellAttack) {
		add("system.bonuses.msak.attack", item.bonusSpellAttack);
		add("system.bonuses.rsak.attack", item.bonusSpellAttack);
	}
	if (item.bonusSpellSaveDc) add("system.bonuses.spell.dc", item.bonusSpellSaveDc);
	if (item.bonusSavingThrow) add("system.bonuses.abilities.save", item.bonusSavingThrow);
	if (item.bonusAbilityCheck) add("system.bonuses.abilities.check", item.bonusAbilityCheck);
	if (item.bonusAc && !isArmorLike) add("system.attributes.ac.bonus", item.bonusAc);
	(item.resist || []).filter(it => typeof it === "string").forEach(it => add("system.traits.dr.value", it));
	(item.immune || []).filter(it => typeof it === "string").forEach(it => add("system.traits.di.value", it));
	(item.conditionImmune || []).filter(it => typeof it === "string").forEach(it => add("system.traits.ci.value", it));
	if (!changes.length) return [];
	return [effect(docId, "bonuses", {name: item.name, changes, transfer: true})];
}

function attunement (item) {
	if (!item.reqAttune) return {value: "", text: ""};
	if (item.reqAttune === "optional") return {value: "optional", text: ""};
	return {value: "required", text: typeof item.reqAttune === "string" ? item.reqAttune : ""};
}

export function convertItem (ctx, {id, ent: item, folder = null}) {
	// Items tagged as consumable (miscTags "CNS") are single use even when wondrous, e.g. Spellwrought Tattoos
	const type = item.miscTags?.includes("CNS") && !item.charges && !item.dmg1
		? "consumable"
		: UtilsFoundryItem.getFoundryItemType(item);
	const code = abbr(item.type);
	const rarity = RARITY[item.rarity] ?? "";
	const attune = attunement(item);
	const isMagic = !!rarity || ["unknown (magic)", "varies"].includes(item.rarity) || !!item.bonusWeapon || !!item.bonusAc || !!item.bonusSpellAttack;

	const header = attune.value === "required"
		? `<p><em>Requires attunement${attune.text ? ` ${ctx.html.text(attune.text)}` : ""}</em></p>`
		: "";

	const doc = {
		_id: id,
		name: item.name,
		type,
		folder,
		system: {
			description: {value: header + ctx.html.render(item._fullEntries ?? item.entries), chat: "", unidentified: ""},
			identifier: ctx.identifier(item.name),
			source: ctx.sourceField(item),
			quantity: 1,
			weight: {value: item.weight ?? 0, units: "lb"},
			price: price(item.value),
			rarity,
			attunement: attune.value,
			attuned: false,
			equipped: false,
			identified: true,
			properties: isMagic ? ["mgc"] : [],
			uses: itemUses(item) ?? {max: "", spent: 0, recovery: []},
			activities: {},
		},
		effects: [],
	};
	const sys = doc.system;
	const baseItem = item.baseItem ? slugify(item.baseItem.split("|")[0]).replace(/-/g, "") : "";

	switch (type) {
		case "weapon": {
			const ranged = code === "R" || code === "F";
			const category = item.weaponCategory === "martial" ? "martial" : "simple";
			sys.type = {value: `${category}${ranged ? "R" : "M"}`, baseItem};
			(item.property || []).forEach(p => {
				const prop = WEAPON_PROPERTIES[String(p.uid ?? p).split("|")[0]];
				if (prop) sys.properties.push(prop);
			});
			if (item.dmg1) {
				sys.damage = {
					base: damagePart(item.dmg1, [DAMAGE_TYPE_CODES[item.dmgType]]),
					versatile: item.dmg2 ? damagePart(item.dmg2, [DAMAGE_TYPE_CODES[item.dmgType]]) : damagePart("", []),
				};
			}
			if (item.range) {
				const [short, long] = String(item.range).split("/").map(Number);
				sys.range = {value: short || null, long: long || null, reach: null, units: "ft"};
			}
			sys.magicalBonus = bonus(item.bonusWeapon);
			sys.proficient = null;
			sys.activities = activitiesObject([activity(id, "attack", "attack", {
				attack: {ability: "", bonus: "", critical: {threshold: null}, flat: false, type: {value: ranged ? "ranged" : "melee", classification: "weapon"}},
				damage: {critical: {bonus: ""}, includeBase: true, parts: []},
			})]);
			break;
		}

		case "equipment": {
			let value = "trinket";
			if (ARMOR_TYPES[code]) value = ARMOR_TYPES[code];
			else if (code === "RG") value = "ring";
			else if (code === "RD") value = "rod";
			else if (code === "WD") value = "wand";
			else if (item.wondrous) value = "wondrous";
			sys.type = {value, baseItem};
			if (ARMOR_TYPES[code]) {
				sys.armor = {
					value: item.ac ?? null,
					dex: code === "MA" ? 2 : (code === "HA" ? 0 : null),
					magicalBonus: bonus(item.bonusAc),
				};
				if (item.strength) sys.strength = Number(item.strength);
				if (item.stealth) sys.properties.push("stealthDisadvantage");
			}
			break;
		}

		case "consumable": {
			sys.type = {value: item.poison ? "poison" : (CONSUMABLE_TYPES[code] ?? "trinket"), subtype: ""};
			// Single use: the item is destroyed when its use is spent (potions, scrolls, Spellwrought Tattoos...)
			if (!item.charges) {
				sys.uses = {max: "1", spent: 0, recovery: [], autoDestroy: true};
				sys.activities = activitiesObject([activity(id, "utility", "utility", {
					name: "Use",
					activation: {type: "action", value: 1, condition: "", override: true},
					consumption: {targets: [{type: "itemUses", value: "1", target: "", scaling: {mode: "", formula: ""}}], scaling: {allowed: false, max: ""}, spellSlot: false},
				})]);
			}
			break;
		}

		case "tool":
			sys.type = {value: TOOL_TYPES[code] ?? "", baseItem};
			sys.ability = "";
			break;

		case "container":
			sys.capacity = {count: null, volume: {value: null, units: "cubicFoot"}, weight: {value: null, units: "lb"}};
			break;

		default:
			sys.type = {value: "", subtype: ""};
	}

	if (item.focus) sys.properties.push("foc");

	// Activities that spend the charges, next to any the item already has (e.g. the weapon attack).
	// Not when the site's Foundry data already has hand-made activities for the item.
	const foundryExtra = ctx.foundry.get("item", item);
	if (item.charges && !foundryExtra?.activities?.length) {
		sys.activities = {...sys.activities, ...activitiesObject(chargeActivities(ctx, item, id))};
	}

	doc.effects = bonusEffects(item, id, !!ARMOR_TYPES[code]);
	// A consumable gives its benefit when used, not while it sits in the inventory
	if (doc.type === "consumable") doc.effects.forEach(eff => { eff.transfer = false; });
	applyFoundryData(ctx, doc, foundryExtra);

	return doc;
}

/**
 * Build state: packs, folders, documents, and the registry that turns a 5etools
 * reference (`{@spell ...}`, `{@creature ...}`) into the UUID of a generated document.
 */
import {makeId, slugify} from "./ids.mjs";
import {HtmlRenderer} from "./html.mjs";
import {FoundryData} from "./foundry-data.mjs";

/** Site page per type: together with the hash it identifies an entry, like the site's links do. */
const PROP_PAGE = {
	spell: "spells.html",
	item: "items.html",
	monster: "bestiary.html",
	feat: "feats.html",
	optionalfeature: "optionalfeatures.html",
	race: "races.html",
	class: "classes.html",
	variantrule: "variantrules.html",
	hazard: "trapshazards.html",
	trap: "trapshazards.html",
	object: "objects.html",
	background: "backgrounds.html",
};

const SYSTEM_VERSION = "5.1.0";
const CORE_VERSION = "13.345";

/**
 * Summoned creature: whether a spell or class summons it, and whether its attacks or its
 * saving throw effects add the spell level to the damage ("+ summonSpellLevel").
 */
function summonInfoOf (m) {
	const info = {summoned: !!(m.summonedBySpell || m.summonedByClass), attackLevel: false, saveLevel: false};
	for (const block of ["trait", "action", "bonus", "reaction"]) {
		for (const it of m[block] || []) {
			const txt = JSON.stringify(it.entries || []);
			if (!txt.includes("summonSpellLevel")) continue;
			if (/\{@atkr? /.test(txt)) info.attackLevel = true;
			else info.saveLevel = true;
		}
	}
	return info;
}

export class BuildContext {
	/**
	 * @param {object} opts
	 * @param {string} opts.moduleId
	 * @param {string} opts.source   Source code, e.g. "TCE".
	 * @param {string} [opts.packPrefix]  Prefix of the pack names, when several books share a module ("tce-")
	 * @param {object} [opts.shared]      State shared between the books of one module: {links, foundry}
	 */
	constructor ({moduleId, source, packPrefix = "", shared = null}) {
		this.moduleId = moduleId;
		this.source = source;
		this.sourceFull = Parser.sourceJsonToFull(source).replace(/’/g, "'");
		this.packPrefix = packPrefix;
		this.packs = new Map();
		// The link registry is shared: a book can link to the documents of the others in the same module
		this.links = shared?.links ?? new Map();
		// Creature UUID -> how it scales when summoned (see foundry-data.mjs, summonActivity)
		this.summonInfo = shared?.summonInfo ?? new Map();
		this.warnings = [];
		this.skipped = [];
		this.foundry = shared?.foundry ?? new FoundryData();
		this.html = new HtmlRenderer({resolveLink: (tag, body) => this.resolveLink(tag, body)});
	}

	/* -------------------------------------------- */
	/*  Packs and documents                         */
	/* -------------------------------------------- */

	/** Packs are addressed by their logical name ("spells"); `name` is the one in the module ("tce-spells"). */
	pack (name, {label, type}) {
		if (!this.packs.has(name)) this.packs.set(name, {name: `${this.packPrefix}${name}`, label, type, docs: [], folders: new Map()});
		return this.packs.get(name);
	}

	_packName (pack) {
		return this.packs.get(pack)?.name ?? `${this.packPrefix}${pack}`;
	}

	docId (pack, key) {
		return makeId(this.moduleId, this._packName(pack), key);
	}

	uuid (pack, id) {
		const {name, type} = this.packs.get(pack);
		return `Compendium.${this.moduleId}.${name}.${type}.${id}`;
	}

	/** Folder inside a pack (created only once); returns its id. */
	folder (pack, name, parentId = null) {
		const p = this.packs.get(pack);
		const key = `${parentId || ""}/${name}`;
		if (!p.folders.has(key)) {
			const _id = makeId(this.moduleId, p.name, "folder", key);
			p.folders.set(key, {
				_id,
				_key: `!folders!${_id}`,
				name,
				type: p.type,
				folder: parentId,
				sorting: "a",
				sort: 0,
				color: null,
				description: "",
				flags: {},
				_stats: this.stats(),
			});
		}
		return p.folders.get(key)._id;
	}

	addDoc (pack, doc) {
		const p = this.packs.get(pack);
		const collection = {Item: "items", Actor: "actors", JournalEntry: "journal"}[p.type];
		doc._key = `!${collection}!${doc._id}`;
		doc._stats = this.stats();
		doc.sort ??= 0;
		doc.ownership ??= {default: 0};
		doc.flags ??= {};
		(doc.effects || []).forEach(eff => {
			eff._key = `!${collection}.effects!${doc._id}.${eff._id}`;
			eff._stats ??= this.stats();
		});
		(doc.items || []).forEach(item => {
			item._key = `!actors.items!${doc._id}.${item._id}`;
			item._stats ??= this.stats();
			(item.effects || []).forEach(eff => {
				eff._key = `!actors.items.effects!${doc._id}.${item._id}.${eff._id}`;
				eff._stats ??= this.stats();
			});
		});
		(doc.pages || []).forEach(page => {
			page._key = `!journal.pages!${doc._id}.${page._id}`;
			page._stats ??= this.stats();
		});
		p.docs.push(doc);
		return doc;
	}

	stats () {
		return {
			coreVersion: CORE_VERSION,
			systemId: "dnd5e",
			systemVersion: SYSTEM_VERSION,
			createdTime: null,
			modifiedTime: null,
			lastModifiedBy: null,
		};
	}

	/** `system.source` field of dnd5e. */
	sourceField (ent, {rules = "2014"} = {}) {
		return {
			book: this.sourceFull,
			page: ent.page != null ? String(ent.page) : "",
			custom: "",
			license: "",
			rules,
			revision: 1,
		};
	}

	identifier (name) {
		return slugify(name);
	}

	/* -------------------------------------------- */
	/*  Links                                       */
	/* -------------------------------------------- */

	/** Records that a 5etools entry has become the document `uuid`. */
	register (prop, ent, uuid) {
		for (const key of this._entityKeys(prop, ent)) this.links.set(key, uuid);
		if (prop === "monster") this.summonInfo.set(uuid, summonInfoOf(ent));
	}

	_entityKeys (prop, ent) {
		switch (prop) {
			case "subclass":
				return [`subclass|${ent.shortName}|${ent.className}|${ent.source}`.toLowerCase()];
			case "classFeature":
			case "subclassFeature":
				return [`classes.html#${UrlUtil.URL_TO_HASH_BUILDER[prop](ent)}`.toLowerCase()];
			default: {
				const page = PROP_PAGE[prop];
				if (!page) return [];
				return [`${page}#${UrlUtil.URL_TO_HASH_BUILDER[prop](ent)}`.toLowerCase()];
			}
		}
	}

	resolveLink (tag, body) {
		try {
			if (tag === "subclass") {
				const u = DataUtil.subclass.unpackUid(body);
				return this.links.get(`subclass|${u.shortName}|${u.className}|${u.source}`.toLowerCase()) || null;
			}
			const meta = Renderer.utils.getTagMeta(`@${tag}`, body);
			if (!meta?.page) return null;
			const hash = meta.hashHover ?? meta.hash;
			return this.links.get(`${meta.page}#${hash}`.toLowerCase()) || null;
		} catch {
			return null;
		}
	}

	/* -------------------------------------------- */

	warn (msg) {
		this.warnings.push(msg);
	}

	skip (prop, ent, reason) {
		this.skipped.push({prop, name: ent.name, reason});
	}
}

/**
 * Which entries go into the compendium.
 *
 * Rules (edition "2024", the default):
 * - only entries whose source is the requested one;
 * - an entry with `reprintedAs` is dropped: its latest version lives in another book
 *   (unless --keep-reprints);
 * - a subclass appears once per class version (PHB and XPHB): the version for the
 *   2024 class is kept. If any version of the subclass has been reprinted, the whole
 *   subclass is dropped;
 * - optional class features of a book (e.g. TCE's for the PHB classes) only make sense
 *   on the 2014 classes: with edition "2024" they are dropped;
 * - artificer infusions are dropped if the book's artificer class is dropped;
 * - sidekick classes and reskins are never included.
 *
 * With edition "2014": subclasses for the 2014 class, optional features included.
 */
import {loadAll, sourceOf} from "./env.mjs";

const isReprinted = ent => !!ent.reprintedAs?.length;

const reprintTarget = ent => (ent.reprintedAs || []).map(it => (typeof it === "string" ? it : it.uid)).join(", ");

export async function selectEntries (ctx, {source, edition, keepReprints}) {
	const S = source.toLowerCase();
	const fromSource = ent => (sourceOf(ent) || "").toLowerCase() === S;

	const keep = prop => ent => {
		if (!keepReprints && isReprinted(ent)) {
			ctx.skip(prop, ent, `ristampato come ${reprintTarget(ent)}`);
			return false;
		}
		return true;
	};

	const pick = async prop => (await loadAll(prop)).filter(fromSource);

	/* ---- Classes ---- */
	const allClasses = await loadAll("class");
	const classByKey = new Map(allClasses.map(c => [`${c.name}|${c.source}`.toLowerCase(), c]));

	const classes = allClasses
		.filter(fromSource)
		.filter(c => {
			if (c.isSidekick) { ctx.skip("class", c, "classe sidekick, non standard"); return false; }
			if (c.reskinOf) { ctx.skip("class", c, "reskin di un'altra classe"); return false; }
			return true;
		})
		.filter(keep("class"));
	const classesKept = new Set(classes.map(c => `${c.name}|${c.source}`.toLowerCase()));

	/* ---- Subclasses: one version per subclass ---- */
	const groups = new Map();
	for (const sc of await pick("subclass")) {
		const k = `${sc.className}|${sc.shortName}|${sc.source}`.toLowerCase();
		groups.set(k, [...(groups.get(k) || []), sc]);
	}
	const subclasses = [];
	for (const versions of groups.values()) {
		const reprinted = versions.find(isReprinted);
		if (reprinted && !keepReprints) {
			ctx.skip("subclass", versions[0], `ristampata come ${reprintTarget(reprinted)}`);
			continue;
		}
		const want = edition === "2024" ? "one" : "classic";
		const scored = versions
			.map(sc => {
				const cls = classByKey.get(`${sc.className}|${sc.classSource}`.toLowerCase());
				let score = 0;
				if (cls?.edition === want) score += 2;
				if (cls && !isReprinted(cls)) score += 1;
				if (classesKept.has(`${sc.className}|${sc.classSource}`.toLowerCase())) score += 4;
				return {sc, score};
			})
			.sort((a, b) => b.score - a.score);
		subclasses.push(scored[0].sc);
	}

	/* ---- Optional class features of classes from other books ---- */
	// The features of a class from this book follow the class (they are built with it, or dropped with it)
	const sourceClasses = new Set(allClasses.filter(fromSource).map(c => `${c.name}|${c.source}`.toLowerCase()));
	const classFeatures = (await pick("classFeature"))
		.filter(f => !sourceClasses.has(`${f.className}|${f.classSource}`.toLowerCase()))
		.filter(f => {
			const cls = classByKey.get(`${f.className}|${f.classSource}`.toLowerCase());
			if (!cls || cls.isSidekick) return false;
			if (ctx.foundry.get("classFeature", f)?.isIgnored) return false;
			if (edition === "2024" && cls.edition !== "one") {
				ctx.skip("classFeature", f, `privilegio opzionale per ${f.className} 2014`);
				return false;
			}
			return true;
		})
		.filter(keep("classFeature"));

	/* ---- Optional features ---- */
	const sourceArtificerDropped = (await pick("class")).some(c => c.name === "Artificer") && !classes.some(c => c.name === "Artificer");
	const optionalfeatures = (await pick("optionalfeature"))
		.filter(keep("optionalfeature"))
		.filter(o => {
			if (sourceArtificerDropped && (o.featureType || []).every(t => t === "AI")) {
				ctx.skip("optionalfeature", o, "infusione dell'artefice, classe esclusa");
				return false;
			}
			return true;
		});

	return {
		classes,
		subclasses,
		classFeatures,
		optionalfeatures,
		spells: (await pick("spell")).filter(keep("spell")),
		items: (await pick("item")).filter(it => !it._isItemGroup).filter(keep("item")),
		feats: (await pick("feat")).filter(keep("feat")),
		races: (await pick("race")).filter(r => !r._versionBase_isVersion).filter(keep("race")),
		monsters: (await pick("monster")).filter(keep("monster")),
		variantrules: (await pick("variantrule")).filter(keep("variantrule")),
		hazards: (await pick("hazard")).filter(keep("hazard")),
		objects: (await pick("object")).filter(keep("object")),
	};
}

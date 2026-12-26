#!/usr/bin/env node
/**
 * Generates a Foundry VTT module (dnd5e system) with the compendiums of one 5etools source,
 * or of several sources listed in a JSON file.
 *
 *   node foundry/build.mjs --source TCE
 *   node foundry/build.mjs --bundle foundry/bundle.json
 *
 * See foundry/README.md for the options.
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import {parseArgs} from "node:util";
import {fileURLToPath} from "node:url";

const HELP = `Uso: node foundry/build.mjs [opzioni]

  --source <codice>     Fonte da convertire (default: TCE). Codici in js/parser.js
  --bundle <file.json>  Un unico modulo con tutti i libri elencati nel file
                        (vedi foundry/bundle.json). Ignora le opzioni per libro qui sotto
  --edition <2024|2014> 2024: sottoclassi per le classi 2024, niente privilegi
                        opzionali per le classi 2014 (default). 2014: il contrario
  --keep-reprints       Tiene anche le voci ristampate in un altro manuale
  --keep-reprints-of <tipi>
                        Come sopra, ma solo per questi tipi, separati da virgola
                        (item, spell, feat, subclass, optionalfeature, race, monster...)
  --book-section <nome> Aggiunge al compendio Rules una sezione del libro, per nome
                        (ripetibile). Es. --book-section "Awarding Magic Items"
  --module-id <id>      Id del modulo Foundry (default: 5etools-<fonte>, o quello del bundle)
  --out <cartella>      Cartella di output (default: foundry/dist)
  --no-pack             Scrive solo i sorgenti JSON, senza compilare i LevelDB
  -h, --help            Questo aiuto
`;

const {values: args} = parseArgs({
	options: {
		"source": {type: "string", default: "TCE"},
		"bundle": {type: "string"},
		"edition": {type: "string"},
		"keep-reprints": {type: "boolean", default: false},
		"keep-reprints-of": {type: "string", default: ""},
		"book-section": {type: "string", multiple: true, default: []},
		"module-id": {type: "string"},
		"out": {type: "string"},
		"no-pack": {type: "boolean", default: false},
		"help": {type: "boolean", short: "h", default: false},
	},
});

const fail = msg => {
	process.stderr.write(`${msg}\n`);
	process.exit(1);
};

if (args.help) {
	process.stdout.write(HELP);
	process.exit(0);
}

// Paths are resolved before env.mjs moves into the repo root
const outDir = path.resolve(args.out ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "dist"));
let bundle = null;
if (args.bundle) {
	try {
		bundle = JSON.parse(fs.readFileSync(path.resolve(args.bundle), "utf8"));
	} catch (e) {
		fail(`Impossibile leggere il bundle "${args.bundle}": ${e.message}`);
	}
	if (!Array.isArray(bundle.books) || !bundle.books.length) fail(`Il bundle "${args.bundle}" non ha libri ("books")`);
}

const edition = args.edition ?? bundle?.edition ?? "2024";
if (!["2024", "2014"].includes(edition)) fail(`--edition deve essere 2024 o 2014, non "${edition}"`);

await import("./lib/env.mjs");
const {build, buildBundle} = await import("./lib/build.mjs");

const toSource = code => {
	const source = Parser.sourceJsonToJson?.(code) ?? code;
	if (!Parser.SOURCE_JSON_TO_FULL[source]) fail(`Fonte sconosciuta: "${code}"`);
	return source;
};
// Types for --keep-reprints-of, also accepted in the plural ("items")
const TYPES = ["class", "subclass", "classfeature", "optionalfeature", "spell", "item", "feat", "race", "monster", "variantrule", "hazard", "object"];
const typeList = list => (Array.isArray(list) ? list : String(list || "").split(","))
	.map(it => it.trim().toLowerCase())
	.filter(Boolean)
	.map(it => {
		const type = [it, it.replace(/s$/, ""), it.replace(/es$/, "")].find(t => TYPES.includes(t));
		if (!TYPES.includes(type)) fail(`Tipo sconosciuto in --keep-reprints-of: "${it}". Tipi: ${TYPES.join(", ")}`);
		return type;
	});

const t0 = Date.now();
let result;
let books;
let moduleId;
if (bundle) {
	books = bundle.books.map(b => ({
		source: toSource(b.source),
		keepReprints: !!b.keepReprints,
		keepReprintsOf: typeList(b.keepReprintsOf),
		bookSections: b.bookSections || [],
	}));
	const dupe = books.find((b, i) => books.findIndex(o => o.source === b.source) !== i);
	if (dupe) fail(`Fonte ripetuta nel bundle: ${dupe.source}`);
	moduleId = args["module-id"] ?? bundle.moduleId ?? "5etools-library";
	result = await buildBundle({moduleId, title: bundle.title ?? "5etools Library", edition, books, outDir, pack: !args["no-pack"]});
} else {
	books = [{
		source: toSource(args.source),
		keepReprints: args["keep-reprints"],
		keepReprintsOf: typeList(args["keep-reprints-of"]),
		bookSections: args["book-section"],
	}];
	moduleId = args["module-id"] ?? `5etools-${books[0].source.toLowerCase()}`;
	const res = await build({...books[0], edition, moduleId, outDir, pack: !args["no-pack"]});
	result = {...res, ctxs: [res.ctx]};
}
const {ctxs, moduleDir, srcDir, packs, compiled} = result;

/* ---------------- Report ---------------- */
const lines = [];
const title = ctxs.length === 1 ? ctxs[0].sourceFull : (bundle.title ?? moduleId);
lines.push(`# ${title}: compendi Foundry`, "");
lines.push(`- Modulo: \`${moduleId}\``);
lines.push(`- Edizione: ${edition}`);
lines.push(`- Generato: ${new Date().toISOString()}`, "");
lines.push("## Compendi", "", "| Compendio | Tipo | Documenti |", "|---|---|---|");
packs.forEach(p => lines.push(`| ${p.label} | ${p.type} | ${p.docs.length} |`));
lines.push("");
ctxs.forEach((ctx, i) => {
	const book = books[i];
	const h = ctxs.length === 1 ? "##" : "###";
	if (ctxs.length > 1) {
		lines.push(`## ${ctx.sourceFull}`, "");
		const opts = [
			book.keepReprints && "ristampe incluse",
			book.keepReprintsOf.length && `ristampe incluse per: ${book.keepReprintsOf.join(", ")}`,
			book.bookSections.length && `sezioni del libro: ${book.bookSections.join(", ")}`,
		].filter(Boolean);
		if (opts.length) lines.push(`Opzioni: ${opts.join("; ")}`, "");
	} else if (book.keepReprints || book.keepReprintsOf.length) {
		lines.splice(3, 0, `- Ristampe incluse${book.keepReprintsOf.length ? ` per: ${book.keepReprintsOf.join(", ")}` : ""}`);
	}
	if (ctx.skipped.length) {
		lines.push(`${h} Escluse (${ctx.skipped.length})`, "", "| Tipo | Voce | Motivo |", "|---|---|---|");
		ctx.skipped.forEach(s => lines.push(`| ${s.prop} | ${s.name} | ${s.reason} |`));
		lines.push("");
	}
	const warnings = [...new Set(ctx.warnings)];
	if (warnings.length) {
		lines.push(`${h} Avvisi (${warnings.length})`, "");
		warnings.forEach(w => lines.push(`- ${w}`));
		lines.push("");
	}
});
const reportPath = path.join(outDir, `${moduleId}-report.md`);
fs.writeFileSync(reportPath, `${lines.join("\n")}\n`);

const total = packs.reduce((n, p) => n + p.docs.length, 0);
const skipped = ctxs.reduce((n, c) => n + c.skipped.length, 0);
const warned = ctxs.reduce((n, c) => n + new Set(c.warnings).size, 0);
process.stdout.write([
	`${title}: ${total} documenti in ${packs.length} compendi (${((Date.now() - t0) / 1000).toFixed(1)} s)`,
	...(ctxs.length === 1
		? packs.map(p => `  ${p.name.padEnd(16)} ${String(p.docs.length).padStart(4)}`)
		: ctxs.map(c => `  ${c.source.padEnd(8)} ${String([...c.packs.values()].reduce((n, p) => n + p.docs.length, 0)).padStart(5)}  ${c.sourceFull}`)),
	`Escluse: ${skipped}. Avvisi: ${warned}.`,
	`Modulo:   ${moduleDir}${compiled ? "" : " (LevelDB non compilati)"}`,
	`Sorgenti: ${srcDir}`,
	`Report:   ${reportPath}`,
	"",
].join("\n"));

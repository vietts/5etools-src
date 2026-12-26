#!/usr/bin/env node
/**
 * Generates a Foundry VTT module (dnd5e system) with the compendiums of one 5etools source.
 *
 *   node foundry/build.mjs --source TCE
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
  --edition <2024|2014> 2024: sottoclassi per le classi 2024, niente privilegi
                        opzionali per le classi 2014 (default). 2014: il contrario
  --keep-reprints       Tiene anche le voci ristampate in un altro manuale
  --keep-reprints-of <tipi>
                        Come sopra, ma solo per questi tipi, separati da virgola
                        (item, spell, feat, subclass, optionalfeature, race, monster...)
  --book-section <nome> Aggiunge al compendio Rules una sezione del libro, per nome
                        (ripetibile). Es. --book-section "Awarding Magic Items"
  --module-id <id>      Id del modulo Foundry (default: 5etools-<fonte>)
  --out <cartella>      Cartella di output (default: foundry/dist)
  --no-pack             Scrive solo i sorgenti JSON, senza compilare i LevelDB
  -h, --help            Questo aiuto
`;

const {values: args} = parseArgs({
	options: {
		"source": {type: "string", default: "TCE"},
		"edition": {type: "string", default: "2024"},
		"keep-reprints": {type: "boolean", default: false},
		"keep-reprints-of": {type: "string", default: ""},
		"book-section": {type: "string", multiple: true, default: []},
		"module-id": {type: "string"},
		"out": {type: "string"},
		"no-pack": {type: "boolean", default: false},
		"help": {type: "boolean", short: "h", default: false},
	},
});

if (args.help) {
	process.stdout.write(HELP);
	process.exit(0);
}
if (!["2024", "2014"].includes(args.edition)) {
	process.stderr.write(`--edition deve essere 2024 o 2014, non "${args.edition}"\n`);
	process.exit(1);
}

// Paths are resolved before env.mjs moves into the repo root
const outDir = path.resolve(args.out ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "dist"));

await import("./lib/env.mjs");
const {build} = await import("./lib/build.mjs");

const source = Parser.sourceJsonToJson?.(args.source) ?? args.source;
if (!Parser.SOURCE_JSON_TO_FULL[source]) {
	process.stderr.write(`Fonte sconosciuta: "${args.source}"\n`);
	process.exit(1);
}

const moduleId = args["module-id"] ?? `5etools-${source.toLowerCase()}`;

const t0 = Date.now();
const {ctx, moduleDir, srcDir, packs, compiled} = await build({
	source,
	edition: args.edition,
	keepReprints: args["keep-reprints"],
	keepReprintsOf: args["keep-reprints-of"].split(",").map(it => it.trim().toLowerCase().replace(/s$/, "")).filter(Boolean),
	bookSections: args["book-section"],
	moduleId,
	outDir,
	pack: !args["no-pack"],
});

/* ---------------- Report ---------------- */
const lines = [];
lines.push(`# ${ctx.sourceFull}: compendi Foundry`, "");
lines.push(`- Modulo: \`${moduleId}\``);
lines.push(`- Edizione: ${args.edition}${args["keep-reprints"] ? ", ristampe incluse" : ""}${args["keep-reprints-of"] ? `, ristampe incluse per: ${args["keep-reprints-of"]}` : ""}`);
lines.push(`- Generato: ${new Date().toISOString()}`, "");
lines.push("## Compendi", "", "| Compendio | Tipo | Documenti |", "|---|---|---|");
packs.forEach(p => lines.push(`| ${p.label} | ${p.type} | ${p.docs.length} |`));
lines.push("");
if (ctx.skipped.length) {
	lines.push(`## Escluse (${ctx.skipped.length})`, "", "| Tipo | Voce | Motivo |", "|---|---|---|");
	ctx.skipped.forEach(s => lines.push(`| ${s.prop} | ${s.name} | ${s.reason} |`));
	lines.push("");
}
const warnings = [...new Set(ctx.warnings)];
if (warnings.length) {
	lines.push(`## Avvisi (${warnings.length})`, "");
	warnings.forEach(w => lines.push(`- ${w}`));
	lines.push("");
}
const reportPath = path.join(outDir, `${moduleId}-report.md`);
fs.writeFileSync(reportPath, `${lines.join("\n")}\n`);

const total = packs.reduce((n, p) => n + p.docs.length, 0);
process.stdout.write([
	`${ctx.sourceFull}: ${total} documenti in ${packs.length} compendi (${((Date.now() - t0) / 1000).toFixed(1)} s)`,
	...packs.map(p => `  ${p.name.padEnd(16)} ${String(p.docs.length).padStart(4)}`),
	`Escluse: ${ctx.skipped.length}. Avvisi: ${warnings.length}.`,
	`Modulo:   ${moduleDir}${compiled ? "" : " (LevelDB non compilati)"}`,
	`Sorgenti: ${srcDir}`,
	`Report:   ${reportPath}`,
	"",
].join("\n"));

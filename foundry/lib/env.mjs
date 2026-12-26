/**
 * Loads the site's JavaScript (parser, DataUtil, Renderer, DataLoader) in Node,
 * with JSON files read from disk instead of over the network.
 *
 * After this import the globals `DataUtil`, `DataLoader`, `Renderer`, `Parser`,
 * `UrlUtil`, `SourceUtil` and `MiscUtil` are available.
 */
import path from "node:path";
import process from "node:process";
import {fileURLToPath} from "node:url";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

// The loader reads "data/..." paths relative to the working directory
process.chdir(REPO_ROOT);

// `RegExp.escape` only exists from Node 24; the site code uses it to build magic item variants
if (!RegExp.escape) RegExp.escape = str => String(str).replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");

const ut = await import("../../node/util.js");
await import("../../js/parser.js");
await import("../../js/utils.js");
await import("../../js/render.js");
await import("../../js/render-dice.js");
await import("../../js/utils-dataloader.js");
await import("../../js/hist.js");
await import("../../js/utils-config.js");

ut.patchLoadJson();

/** Every entry of a type, with `_copy` resolved and, for subclasses, the features expanded. */
export async function loadAll (prop) {
	return DataLoader.pCacheAndGetAllSite(prop);
}

export function sourceOf (ent) {
	return SourceUtil.getEntitySource(ent);
}

import crypto from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/**
 * Deterministic 16-character Foundry `_id`. The same input always gives the same id,
 * so a rebuild does not break links (`@UUID[...]`) or documents already imported.
 */
export function makeId (...parts) {
	const hash = crypto.createHash("sha256").update(parts.map(String).join("\u0000")).digest();
	let out = "";
	for (let i = 0; i < 16; ++i) out += ALPHABET[hash[i] % ALPHABET.length];
	return out;
}

/** Identifier in the dnd5e style: "Path of Wild Magic" -> "path-of-wild-magic". */
export function slugify (str) {
	return String(str)
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[’']/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

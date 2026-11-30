#!/usr/bin/env bun
// Copyright 2026 FINOS
// SPDX-License-Identifier: Apache-2.0
//
// Reference offline parser/validator for the `.mck` directive case format
// (spec/mck/case-format.md) used to verify parent-owned format fixtures.

import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";

export type DirectiveKind = "defaults" | "case" | "markdown" | "meta" | "in" | "expect" | "script" | "end";
export type CompareMode = "exact" | "json" | "ir-semantic" | "ion" | "diagnostic";

export interface ParsedPayload {
	readonly path: string;
	readonly encoding: "utf-8" | "hex";
	readonly ref?: string;
	readonly eol: "lf" | "crlf";
	readonly noEofNewline: boolean;
	readonly compare?: CompareMode;
	readonly bytes: Uint8Array;
}

export interface ParsedCase {
	readonly id: string;
	readonly title: string;
	readonly description: string;
	readonly meta: Record<string, unknown>;
	readonly inputs: ParsedPayload[];
	readonly expectations: ParsedPayload[];
	readonly script?: string;
}

export interface ParsedMckFile {
	readonly description: string;
	readonly defaults: Record<string, unknown>;
	readonly cases: ParsedCase[];
}

export interface ParseError {
	readonly line: number;
	readonly code: string;
	readonly message: string;
}

const KNOWN_DIRECTIVES = new Set<DirectiveKind>([
	"defaults",
	"case",
	"markdown",
	"meta",
	"in",
	"expect",
	"script",
	"end",
]);

const COMPARE_MODES = new Set<CompareMode>(["exact", "json", "ir-semantic", "ion", "diagnostic"]);

function validateRelativePath(p: string): string | null {
	if (p.length === 0 || p.startsWith("/") || p.includes("\\") || p.includes("\0")) {
		return `invalid relative path '${p}'`;
	}
	const segments = p.split("/");
	if (segments.some((s) => s === "" || s === "." || s === "..")) {
		return `path traversal or empty segment in '${p}'`;
	}
	return null;
}

function decodeHexPayload(raw: string): Uint8Array | null {
	const cleaned = raw.replace(/\s+/g, "");
	if (cleaned.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(cleaned)) {
		return null;
	}
	const out = new Uint8Array(cleaned.length / 2);
	for (let i = 0; i < out.length; i++) {
		out[i] = Number.parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
	}
	return out;
}

function tokenizeHeader(rest: string): string[] {
	return rest.trim().length === 0 ? [] : rest.trim().split(/\s+/);
}

export function parseMckContent(
	content: string,
	kitRootDir: string,
): { ok: true; file: ParsedMckFile } | { ok: false; errors: ParseError[] } {
	const errors: ParseError[] = [];
	if (content.startsWith("\uFEFF")) {
		errors.push({ line: 1, code: "bom", message: ".mck files must not start with a UTF-8 BOM" });
		return { ok: false, errors };
	}

	const rawLines = content.replace(/\r\n/g, "\n").split("\n");
	// Drop single synthetic empty element from trailing newline at EOF.
	if (rawLines.length > 0 && rawLines[rawLines.length - 1] === "") {
		rawLines.pop();
	}

	interface OpenBlock {
		readonly kind: Exclude<DirectiveKind, "end">;
		readonly line: number;
		readonly headerRest: string;
		readonly customEnd?: string;
		readonly lines: string[];
	}

	const blocks: OpenBlock[] = [];
	let current: OpenBlock | null = null;
	let closedByEnd = false;

	for (let i = 0; i < rawLines.length; i++) {
		const lineNo = i + 1;
		const line = rawLines[i]!;

		if (current?.customEnd !== undefined) {
			if (line === current.customEnd) {
				blocks.push(current);
				current = null;
				closedByEnd = true;
			} else {
				current.lines.push(line);
			}
			continue;
		}

		// Unix shebang `#!/...` is never a directive.
		if (line.startsWith("#!") && !line.startsWith("#!/")) {
			const match = /^#!([a-zA-Z][a-zA-Z0-9_-]*)(?:\s+(.*))?$/.exec(line);
			if (!match) {
				errors.push({ line: lineNo, code: "malformed_directive", message: `malformed directive: ${line}` });
				continue;
			}
			const keyword = match[1]!;
			const rest = match[2] ?? "";
			if (!KNOWN_DIRECTIVES.has(keyword as DirectiveKind)) {
				errors.push({ line: lineNo, code: "unknown_directive", message: `unknown directive #!${keyword}` });
				continue;
			}
			const kind = keyword as DirectiveKind;
			if (current) {
				blocks.push(current);
				current = null;
			}
			if (kind === "end") {
				closedByEnd = true;
				continue;
			}
			closedByEnd = false;
			let customEnd: string | undefined;
			const tokens = tokenizeHeader(rest);
			const endIdx = tokens.indexOf("--end");
			if (endIdx !== -1) {
				customEnd = tokens[endIdx + 1];
				if (!customEnd) {
					errors.push({ line: lineNo, code: "missing_end_marker", message: "--end requires a marker argument" });
					continue;
				}
			}
			current = { kind, line: lineNo, headerRest: rest, customEnd, lines: [] };
			continue;
		}

		if (current) {
			current.lines.push(line);
		} else if (closedByEnd) {
			if (line.trim().length > 0) {
				errors.push({ line: lineNo, code: "stray_text", message: `stray non-blank text outside directive block: ${line}` });
			}
		} else if (line.trim().length > 0) {
			errors.push({ line: lineNo, code: "stray_text", message: `unexpected text before first directive: ${line}` });
		}
	}

	if (current) {
		if (current.customEnd !== undefined) {
			errors.push({
				line: current.line,
				code: "unclosed_custom_end",
				message: `block opened with --end ${current.customEnd} was not closed before EOF`,
			});
		} else {
			blocks.push(current);
		}
	}

	if (errors.length > 0) return { ok: false, errors };

	let fileDescription = "";
	let defaults: Record<string, unknown> = {};
	const cases: ParsedCase[] = [];
	const seenCaseIds = new Set<string>();
	let activeCase: ParsedCase | null = null;

	const appendProse = (existing: string, added: string): string => {
		const trimmed = added.trim();
		if (!trimmed) return existing;
		return existing ? `${existing}\n\n${trimmed}` : trimmed;
	};

	const parsePayloadBlock = (block: OpenBlock, isExpect: boolean): ParsedPayload | null => {
		const tokens = tokenizeHeader(block.headerRest);
		if (tokens.length === 0) {
			errors.push({ line: block.line, code: "missing_path", message: `#!${block.kind} requires a logical path` });
			return null;
		}
		const logicalPath = tokens[0]!;
		const pathErr = validateRelativePath(logicalPath);
		if (pathErr) {
			errors.push({ line: block.line, code: "invalid_path", message: pathErr });
			return null;
		}

		let encoding: "utf-8" | "hex" = "utf-8";
		let ref: string | undefined;
		let eol: "lf" | "crlf" = "lf";
		let noEofNewline = false;
		let compare: CompareMode | undefined = isExpect ? "exact" : undefined;

		for (let t = 1; t < tokens.length; t++) {
			const flag = tokens[t]!;
			if (flag === "--encoding") {
				const val = tokens[++t];
				if (val !== "utf-8" && val !== "hex") {
					errors.push({ line: block.line, code: "invalid_modifier", message: `invalid --encoding '${val}'` });
					return null;
				}
				encoding = val;
			} else if (flag === "--ref") {
				const val = tokens[++t];
				if (!val) {
					errors.push({ line: block.line, code: "invalid_modifier", message: "--ref requires a relative path" });
					return null;
				}
				ref = val;
			} else if (flag === "--eol") {
				const val = tokens[++t];
				if (val !== "lf" && val !== "crlf") {
					errors.push({ line: block.line, code: "invalid_modifier", message: `invalid --eol '${val}'` });
					return null;
				}
				eol = val;
			} else if (flag === "--no-eof-newline") {
				noEofNewline = true;
			} else if (flag === "--end") {
				t++; // already handled during lexing
			} else if (flag === "--compare") {
				if (!isExpect) {
					errors.push({ line: block.line, code: "invalid_modifier", message: "--compare is valid only on #!expect" });
					return null;
				}
				const val = tokens[++t] as CompareMode | undefined;
				if (!val || !COMPARE_MODES.has(val)) {
					errors.push({ line: block.line, code: "invalid_modifier", message: `invalid --compare '${val}'` });
					return null;
				}
				compare = val;
			} else {
				errors.push({ line: block.line, code: "unknown_modifier", message: `unknown modifier '${flag}'` });
				return null;
			}
		}

		if (ref !== undefined) {
			if (block.lines.some((l) => l.length > 0)) {
				errors.push({ line: block.line, code: "ref_with_body", message: "--ref cannot be combined with inline body content" });
				return null;
			}
			const refErr = validateRelativePath(ref);
			if (refErr) {
				errors.push({ line: block.line, code: "ref_escape", message: refErr });
				return null;
			}
			const resolved = resolve(kitRootDir, ref);
			const rel = relative(kitRootDir, resolved);
			if (rel.startsWith("..") || isAbsolute(rel)) {
				errors.push({ line: block.line, code: "ref_escape", message: `--ref '${ref}' escapes kit root` });
				return null;
			}
			if (!existsSync(resolved)) {
				errors.push({ line: block.line, code: "ref_missing", message: `--ref '${ref}' does not exist` });
				return null;
			}
			return {
				path: logicalPath,
				encoding,
				ref,
				eol,
				noEofNewline,
				compare,
				bytes: new Uint8Array(readFileSync(resolved)),
			};
		}

		if (encoding === "hex") {
			const decoded = decodeHexPayload(block.lines.join("\n"));
			if (!decoded) {
				errors.push({ line: block.line, code: "invalid_hex", message: "invalid hexadecimal bytes in --encoding hex payload" });
				return null;
			}
			return { path: logicalPath, encoding, eol, noEofNewline, compare, bytes: decoded };
		}

		const lineSep = eol === "crlf" ? "\r\n" : "\n";
		const text = block.lines.length === 0 ? "" : block.lines.join(lineSep) + (noEofNewline ? "" : lineSep);
		return {
			path: logicalPath,
			encoding,
			eol,
			noEofNewline,
			compare,
			bytes: new TextEncoder().encode(text),
		};
	};

	for (const block of blocks) {
		switch (block.kind) {
			case "defaults": {
				if (activeCase) {
					errors.push({ line: block.line, code: "defaults_after_case", message: "#!defaults must appear before #!case" });
					break;
				}
				try {
					defaults = { ...defaults, ...(Bun.TOML.parse(block.lines.join("\n").trim()) as Record<string, unknown>) };
				} catch (err) {
					errors.push({ line: block.line, code: "invalid_toml", message: String(err) });
				}
				break;
			}
			case "markdown": {
				const prose = block.lines.join("\n");
				if (activeCase) {
					const currentCase: ParsedCase = activeCase;
					activeCase = { ...currentCase, description: appendProse(currentCase.description, prose) };
					cases[cases.length - 1] = activeCase;
				} else {
					fileDescription = appendProse(fileDescription, prose);
				}
				break;
			}
			case "case": {
				const parts = block.headerRest.trim();
				const firstSpace = parts.indexOf(" ");
				const id = firstSpace === -1 ? parts : parts.slice(0, firstSpace);
				const title = firstSpace === -1 ? "" : parts.slice(firstSpace + 1).trim();
				if (!id) {
					errors.push({ line: block.line, code: "missing_case_id", message: "#!case requires an ID" });
					break;
				}
				if (seenCaseIds.has(id)) {
					errors.push({ line: block.line, code: "duplicate_case_id", message: `duplicate case ID '${id}'` });
					break;
				}
				seenCaseIds.add(id);
				activeCase = {
					id,
					title,
					description: block.lines.join("\n").trim(),
					meta: { ...defaults },
					inputs: [],
					expectations: [],
				};
				cases.push(activeCase);
				break;
			}
			case "meta": {
				if (!activeCase) {
					errors.push({ line: block.line, code: "meta_outside_case", message: "#!meta must appear inside a #!case" });
					break;
				}
				try {
					const currentCase: ParsedCase = activeCase;
					const parsed = Bun.TOML.parse(block.lines.join("\n").trim()) as Record<string, unknown>;
					activeCase = { ...currentCase, meta: { ...currentCase.meta, ...parsed } };
					cases[cases.length - 1] = activeCase;
				} catch (err) {
					errors.push({ line: block.line, code: "invalid_toml", message: String(err) });
				}
				break;
			}
			case "in": {
				if (!activeCase) {
					errors.push({ line: block.line, code: "payload_outside_case", message: "#!in must appear inside a #!case" });
					break;
				}
				const payload = parsePayloadBlock(block, false);
				if (payload) activeCase.inputs.push(payload);
				break;
			}
			case "expect": {
				if (!activeCase) {
					errors.push({ line: block.line, code: "payload_outside_case", message: "#!expect must appear inside a #!case" });
					break;
				}
				const payload = parsePayloadBlock(block, true);
				if (payload) activeCase.expectations.push(payload);
				break;
			}
			case "script": {
				if (!activeCase) {
					errors.push({ line: block.line, code: "script_outside_case", message: "#!script must appear inside a #!case" });
					break;
				}
				const currentCase: ParsedCase = activeCase;
				activeCase = { ...currentCase, script: block.lines.join("\n").trim() };
				cases[cases.length - 1] = activeCase;
				break;
			}
		}
	}

	if (errors.length > 0) return { ok: false, errors };
	return { ok: true, file: { description: fileDescription, defaults, cases } };
}

export function parseMckFile(filePath: string, kitRootDir?: string) {
	const root = kitRootDir ?? dirname(filePath);
	const raw = readFileSync(filePath, "utf8");
	return parseMckContent(raw, root);
}

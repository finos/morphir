// Copyright 2026 FINOS
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseCapabilityRegistry, validateRegisteredCapabilities } from "./check-mck-capabilities.ts";
import { parseMckFile } from "./check-mck-format.ts";

const ROOT = resolve(import.meta.dir, "..");
const FIXTURES = resolve(ROOT, "spec/mck/fixtures/case-format");
const VALID = resolve(FIXTURES, "valid");
const INVALID = resolve(FIXTURES, "invalid");
const VNEXT = resolve(ROOT, "spec/mck/vnext");

const decodeText = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

describe(".mck format fixtures", () => {
	test("valid/01-grouped-ir-cases.mck parses defaults, prose, non-executable markdown fences, and exact payloads", () => {
		const res = parseMckFile(resolve(VALID, "01-grouped-ir-cases.mck"), VALID);
		expect(res.ok).toBe(true);
		if (!res.ok) return;
		expect(res.file.description).toContain("This code fence inside #!markdown MUST NOT become a case input.");
		expect(res.file.cases.map((c) => c.id)).toEqual(["values-0002", "values-0011"]);
		expect(res.file.cases[0]!.inputs).toHaveLength(1);
		expect(decodeText(res.file.cases[0]!.inputs[0]!.bytes)).toBe("x\n");
		expect(decodeText(res.file.cases[0]!.expectations[0]!.bytes)).toBe('{ "Variable": "x" }\n');
		expect(res.file.cases[0]!.expectations[0]!.compare).toBe("exact");
		expect(res.file.cases[1]!.expectations[0]!.compare).toBe("json");
	});

	test("valid/02-binary-and-exact.mck preserves hex bytes, no-eof-newline, crlf, external ref, and trailing blank line", () => {
		const res = parseMckFile(resolve(VALID, "02-binary-and-exact.mck"), VALID);
		expect(res.ok).toBe(true);
		if (!res.ok) return;
		const c = res.file.cases[0]!;
		expect(Array.from(c.inputs[0]!.bytes)).toEqual([0xef, 0xbb, 0xbf, 0x7b, 0x7d]);
		expect(decodeText(c.inputs[1]!.bytes)).toBe('{"Variable":"x"}');
		expect(decodeText(c.inputs[2]!.bytes)).toBe("Variable: x\r\n");
		expect(decodeText(c.inputs[3]!.bytes)).toBe("sample-binary-fixture\n");
		expect(decodeText(c.expectations[0]!.bytes)).toBe("line-1\n\n");
		expect(c.expectations[1]!.compare).toBe("diagnostic");
	});

	test("valid/03-shebang-and-custom-end.mck preserves unix shebang and literal directives under --end", () => {
		const res = parseMckFile(resolve(VALID, "03-shebang-and-custom-end.mck"), VALID);
		expect(res.ok).toBe(true);
		if (!res.ok) return;
		const c = res.file.cases[0]!;
		expect(decodeText(c.inputs[0]!.bytes)).toStartWith("#!/usr/bin/env python3\n");
		expect(decodeText(c.inputs[1]!.bytes)).toBe("#!in this is literal payload text\n#!expect also literal text\n");
		expect(c.expectations[0]!.compare).toBe("ir-semantic");
	});

	const expectedErrors: [string, string][] = [
		["err-01-unknown-directive.mck", "unknown_directive"],
		["err-02-ref-with-inline-body.mck", "ref_with_body"],
		["err-03-ref-traversal.mck", "ref_escape"],
		["err-04-duplicate-case-id.mck", "duplicate_case_id"],
		["err-05-stray-text-after-end.mck", "stray_text"],
		["err-06-invalid-hex.mck", "invalid_hex"],
		["err-07-unclosed-custom-end.mck", "unclosed_custom_end"],
	];

	for (const [filename, expectedCode] of expectedErrors) {
		test(`invalid/${filename} fails with ${expectedCode}`, () => {
			const res = parseMckFile(resolve(INVALID, filename), INVALID);
			expect(res.ok).toBe(false);
			if (res.ok) return;
			expect(res.errors.some((e) => e.code === expectedCode)).toBe(true);
		});
	}

	test("all Day-1 vertical slices under spec/mck/vnext parse cleanly with registered capabilities and existing drivers", () => {
		const registry = parseCapabilityRegistry(readFileSync(resolve(ROOT, "spec/mck/capabilities.toml"), "utf8"));
		const sliceFiles = ["ir/values.mck", "mep/frontend-bool.mck", "runtime/cli-compile.mck"];
		const seenIds = new Set<string>();

		for (const rel of sliceFiles) {
			const absPath = resolve(VNEXT, rel);
			const res = parseMckFile(absPath, resolve(absPath, ".."));
			expect(res.ok).toBe(true);
			if (!res.ok) continue;
			expect(res.file.cases.length).toBeGreaterThan(0);

			for (const c of res.file.cases) {
				expect(seenIds.has(c.id)).toBe(false);
				seenIds.add(c.id);
				const reqs = c.meta.requires as string[] | undefined;
				expect(Array.isArray(reqs) && reqs.length > 0).toBe(true);
				expect(validateRegisteredCapabilities(registry, reqs ?? [])).toEqual([]);
				if (typeof c.meta.driver === "string") {
					const driverPath = resolve(absPath, "..", c.meta.driver);
					expect(readFileSync(driverPath, "utf8")).toContain("export function run(ctx)");
				}
				for (const exp of c.expectations) {
					if (exp.path === "ir.json") {
						const parsedIr = JSON.parse(decodeText(exp.bytes)) as {
							formatVersion: number;
							distribution: {
								Library: {
									def: {
										modules: Record<
											string,
											{
												Public: {
													values: Record<string, { Public: { ExpressionBody: { inputTypes: Record<string, unknown> } } }>;
												};
											}
										>;
									};
								};
							};
						};
						expect(parsedIr.formatVersion).toBe(4);
						for (const mod of Object.values(parsedIr.distribution.Library.def.modules)) {
							for (const valDef of Object.values(mod.Public.values)) {
								expect(valDef.Public.ExpressionBody).toBeDefined();
								expect(Array.isArray(valDef.Public.ExpressionBody.inputTypes)).toBe(false);
								expect(typeof valDef.Public.ExpressionBody.inputTypes).toBe("object");
							}
						}
					}
				}
			}
		}
	});

	test("mep-compile.js sends protocol-conforming MEP 0.2.0-draft.1 handshake and extracts decoded IR payload bytes", async () => {
		const { run } = await import(resolve(ROOT, "spec/mck/drivers/mep-compile.js"));
		const expectedIr = JSON.stringify({ formatVersion: 4, distribution: { Library: { packageName: "mck/generic" } } });
		const irBytes = new TextEncoder().encode(expectedIr);
		const irBase64 = Buffer.from(irBytes).toString("base64");

		const calls: { kind: string; method: string; params: unknown }[] = [];
		const writtenActual = new Map<string, Uint8Array>();

		const ctx = {
			meta: {
				languageId: "python",
				packageName: "mck/generic",
				sourceDocuments: ["main.py"],
				profile: "morphir-ir",
				codec: "morphir-json",
				envelopeVersion: "0.1.0-draft.1",
				irVersion: "4.0.0",
			},
			target: { kind: "executable", path: "/mock/ext", args: [] },
			kit: { materializeInputs: () => {} },
			sandbox: {
				create: () => ({
					path: (rel: string) => `/sandbox/${rel}`,
					readText: (rel: string) => {
						expect(rel).toBe("project/main.py");
						return "def ready() -> bool:\n    return True\n";
					},
					treeDigest: () => `sha256-${"a".repeat(64)}`,
				}),
			},
			mep: {
				connect: () => ({
					request: (method: string, params: unknown) => {
						calls.push({ kind: "request", method, params });
						if (method === "morphir.frontend.compileModel") {
							return {
								result: {
									success: true,
									model: {
										envelopeVersion: "0.1.0-draft.1",
										modelId: "urn:morphir:mep:test",
										revision: "rev-1",
										irVersion: "4.0.0",
										profile: "morphir-ir",
										payload: {
											codec: "morphir-json",
											layout: "single-document",
											decodedByteLength: irBytes.length,
											sha256: "b".repeat(64),
											content: irBase64,
										},
									},
									diagnostics: [],
								},
							};
						}
						return { result: {} };
					},
					notify: (method: string, params: unknown) => {
						calls.push({ kind: "notify", method, params });
					},
					close: () => ({ exitCode: 0 }),
				}),
			},
			observe: () => {},
			actual: {
				writeBytes: (relPath: string, bytes: Uint8Array) => {
					writtenActual.set(relPath, bytes);
				},
			},
		};

		run(ctx);

		expect(calls.map((c) => `${c.kind}:${c.method}`)).toEqual([
			"request:morphir.extension.describe",
			"request:morphir.initialize",
			"notify:morphir.initialized",
			"request:morphir.frontend.compileModel",
			"request:morphir.shutdown",
			"notify:morphir.exit",
		]);

		const initParams = calls[1]!.params as Record<string, unknown>;
		expect(initParams.protocolVersions).toEqual(["0.2.0-draft.1"]);
		expect((initParams.host as Record<string, unknown>).kind).toBe("cli");
		expect(Array.isArray((initParams.modelTransport as Record<string, unknown>).tuples)).toBe(true);

		const compileParams = calls[3]!.params as Record<string, unknown>;
		expect(compileParams.languageId).toBe("python");
		expect((compileParams.package as Record<string, unknown>).name).toBe("mck/generic");
		expect(compileParams.contextDigest).toBe("a".repeat(64));
		expect(((compileParams.sources as { documents: { uri: string }[] }).documents)[0]!.uri).toBe("main.py");

		expect(decodeText(writtenActual.get("ir.json")!)).toBe(expectedIr);
	});
});

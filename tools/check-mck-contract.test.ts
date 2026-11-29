// Copyright 2026 FINOS
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import {
	SCHEMA_BASE_URL,
	checkExactSchemaUrl,
	compareEnumWithSchema,
	compareRecordWithSchema,
	verifyContractDrift,
} from "./check-mck-contract.ts";

const ROOT = resolve(import.meta.dir, "..");

describe("MCK vNext Morphir contract vs derived JSON Schemas", () => {
	test("all four derived JSON Schemas match compiled spec/mck/contract/morphir-ir.json with zero drift", () => {
		expect(verifyContractDrift(ROOT)).toEqual([]);
	});

	test("detects missing, extra, and optionality-mismatched fields", () => {
		const errors = compareRecordWithSchema(
			"test",
			[
				{ wireName: "$schema", optional: false },
				{ wireName: "kitDigest", optional: false },
				{ wireName: "diff", optional: true },
			],
			{
				required: ["$schema", "diff"],
				properties: {
					$schema: { type: "string" },
					diff: { type: ["string", "null"] },
					extraField: { type: "string" },
				},
			},
		);
		expect(errors).toEqual([
			"test: missing property 'kitDigest' from Morphir contract",
			"test: required Morphir field 'kitDigest' is not required in schema",
			"test: optional Morphir field 'diff' is marked required in schema",
			"test: extra schema property 'extraField' not present in Morphir contract",
		]);
	});

	test("detects enum drift", () => {
		const errors = compareEnumWithSchema("verdict", ["pass", "fail", "under-claim"], ["pass", "fail"]);
		expect(errors).toHaveLength(1);
		expect(errors[0]).toContain("enum mismatch");
	});

	test("enforces exact prerelease $schema URL as first member", () => {
		const expected = `${SCHEMA_BASE_URL}/observations.schema.json`;
		expect(checkExactSchemaUrl({ $schema: expected, records: [] }, expected)).toBeNull();
		expect(
			checkExactSchemaUrl(
				{ $schema: "https://morphir.finos.org/schemas/mck/0.1.0-preview.2/observations.schema.json" },
				expected,
			),
		).toContain("expected exact");
		expect(checkExactSchemaUrl({ records: [], $schema: expected }, expected)).toContain("first member");
	});
});

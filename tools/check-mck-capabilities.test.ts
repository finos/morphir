// Copyright 2026 FINOS
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
	isCapabilityClaimed,
	isCaseRequired,
	parseCapabilityRegistry,
	projectMepDescribeToClaims,
	validateRegisteredCapabilities,
} from "./check-mck-capabilities.ts";

const ROOT = resolve(import.meta.dir, "..");

describe("MCK vNext capability vocabulary and matching", () => {
	const registry = parseCapabilityRegistry(readFileSync(resolve(ROOT, "spec/mck/capabilities.toml"), "utf8"));
	const vectors = JSON.parse(readFileSync(resolve(ROOT, "spec/mck/capability-vectors.json"), "utf8"));

	test("registry parses cleanly and covers all four namespaces", () => {
		const namespaces = new Set(registry.map((e) => e.namespace));
		expect(namespaces).toEqual(new Set(["ir-codec", "ir-feature", "mep", "extension-role", "runtime"]));
		expect(registry.length).toBeGreaterThanOrEqual(25);
	});

	test("rejects unknown capability identifiers", () => {
		expect(validateRegisteredCapabilities(registry, ["ir.codec.v4.json", "ir.codec.v4.nonexistent"])).toEqual([
			"ir.codec.v4.nonexistent",
		]);
		expect(validateRegisteredCapabilities(registry, ["BAD_CAP"])).toEqual(["BAD_CAP"]);
	});

	test("passes all claim matching vectors", () => {
		for (const vec of vectors.claimMatchingVectors) {
			for (const q of vec.queries ?? []) {
				expect(isCapabilityClaimed(vec.claims, q.id)).toBe(q.expected);
			}
			for (const c of vec.cases ?? []) {
				expect(isCaseRequired(vec.claims, c.requires)).toBe(c.expectedRequired);
			}
		}
	});

	test("passes all MEP describe projection vectors", () => {
		for (const vec of vectors.mepDescribeProjectionVectors) {
			const projected = projectMepDescribeToClaims(vec.describe);
			expect(projected).toEqual(vec.expectedClaims);
			expect(validateRegisteredCapabilities(registry, [...projected.include, ...projected.exclude])).toEqual([]);
		}
	});
});

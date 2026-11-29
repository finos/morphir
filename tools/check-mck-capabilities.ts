#!/usr/bin/env bun
// Copyright 2026 FINOS
// SPDX-License-Identifier: Apache-2.0
//
// Validates spec/mck/capabilities.toml and exercises the pure capability
// prefix-matching and MEP describe projection rules against
// spec/mck/capability-vectors.json.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export interface CapabilityEntry {
	readonly id: string;
	readonly namespace: string;
	readonly description: string;
}

export interface CapabilityClaimSet {
	readonly include: readonly string[];
	readonly exclude: readonly string[];
}

const CAPABILITY_ID_RE = /^[a-z][a-z0-9_-]*(\.[a-z0-9][a-z0-9_-]*)+$/;
const VALID_NAMESPACES = new Set(["ir-codec", "ir-feature", "mep", "extension-role", "runtime"]);

export function isValidCapabilityId(id: string): boolean {
	return CAPABILITY_ID_RE.test(id);
}

/**
 * Pure dot-segment prefix check: returns true iff `prefix` equals `candidate`
 * or matches a whole leading dot-segment sequence of `candidate`.
 */
export function isCapabilityPrefix(prefix: string, candidate: string): boolean {
	return candidate === prefix || candidate.startsWith(`${prefix}.`);
}

export function isCapabilityClaimed(claims: CapabilityClaimSet, id: string): boolean {
	const included = claims.include.some((inc) => isCapabilityPrefix(inc, id));
	if (!included) return false;
	const excluded = claims.exclude.some((exc) => isCapabilityPrefix(exc, id));
	return !excluded;
}

export function isCaseRequired(claims: CapabilityClaimSet, requires: readonly string[]): boolean {
	return requires.length > 0 && requires.every((id) => isCapabilityClaimed(claims, id));
}

export function parseCapabilityRegistry(tomlText: string): CapabilityEntry[] {
	const parsed = Bun.TOML.parse(tomlText) as {
		contract_family_version?: unknown;
		capability?: unknown;
	};
	if (parsed.contract_family_version !== "0.1.0-preview.1") {
		throw new Error(`unexpected contract_family_version: ${String(parsed.contract_family_version)}`);
	}
	if (!Array.isArray(parsed.capability) || parsed.capability.length === 0) {
		throw new Error("registry must define at least one [[capability]] entry");
	}
	const seen = new Set<string>();
	const entries: CapabilityEntry[] = [];
	for (const raw of parsed.capability) {
		if (!raw || typeof raw !== "object") throw new Error("invalid capability entry");
		const entry = raw as Record<string, unknown>;
		const id = entry.id;
		const ns = entry.namespace;
		const desc = entry.description;
		if (typeof id !== "string" || !isValidCapabilityId(id)) {
			throw new Error(`invalid capability id: ${String(id)}`);
		}
		if (seen.has(id)) {
			throw new Error(`duplicate capability id: ${id}`);
		}
		seen.add(id);
		if (typeof ns !== "string" || !VALID_NAMESPACES.has(ns)) {
			throw new Error(`invalid namespace for ${id}: ${String(ns)}`);
		}
		if (typeof desc !== "string" || desc.trim().length === 0) {
			throw new Error(`missing description for ${id}`);
		}
		entries.push({ id, namespace: ns, description: desc });
	}
	return entries;
}

export function validateRegisteredCapabilities(
	registry: readonly CapabilityEntry[],
	ids: readonly string[],
): string[] {
	const known = new Set(registry.map((e) => e.id));
	const unknown: string[] = [];
	for (const id of ids) {
		if (!isValidCapabilityId(id) || !known.has(id)) {
			unknown.push(id);
		}
	}
	return unknown;
}

interface MepFeatureSupport {
	readonly support?: "full" | "partial" | "none";
	readonly without?: readonly string[];
}

interface MepTransportTuple {
	readonly operation?: string;
	readonly profile?: string;
	readonly codec?: string;
	readonly envelopeVersion?: string;
	readonly irVersion?: string;
}

interface MepModelTransportSupport {
	readonly tuples?: readonly MepTransportTuple[];
	readonly limits?: Record<string, unknown>;
	readonly guarantees?: readonly string[];
}

export interface MepDescribeInput {
	readonly claimsVersion?: string;
	readonly protocolVersions?: readonly string[];
	readonly extension?: Record<string, unknown>;
	readonly capabilities?: {
		readonly modelTransport?: MepModelTransportSupport;
		readonly modelAccess?: {
			readonly supported?: boolean;
			readonly tuples?: readonly unknown[];
		};
		readonly frontend?: { readonly lowers?: Readonly<Record<string, MepFeatureSupport>> };
		readonly backend?: { readonly accepts?: Readonly<Record<string, MepFeatureSupport>> };
		readonly validator?: Record<string, unknown>;
	};
}

/**
 * Deterministic projection from a guest's MEP `describe` response into the
 * unified `{ include, exclude }` MCK capability claim set.
 *
 * Follows the normative MEP wire shape (`spec/mep/smithy/model/model-transport.smithy`):
 * `capabilities.modelTransport` is a `ModelTransportSupport` object with `tuples` and `limits`,
 * and codecs are `"morphir-json"` and `"ion-binary"`.
 */
export function projectMepDescribeToClaims(describe: MepDescribeInput): CapabilityClaimSet {
	const include: string[] = [];
	const exclude: string[] = [];
	const addUnique = (target: string[], id: string): void => {
		if (!target.includes(id)) target.push(id);
	};

	const versions = describe.protocolVersions ?? [];
	if (versions.some((v) => v === "0.1" || v.startsWith("0.1."))) {
		addUnique(include, "mep.0_1.lifecycle");
	}
	if (versions.some((v) => v === "0.2" || v.startsWith("0.2."))) {
		addUnique(include, "mep.0_2.lifecycle");
	}

	const caps = describe.capabilities ?? {};
	const transport = caps.modelTransport;
	const tuples = Array.isArray(transport?.tuples) ? transport.tuples : [];
	for (const tuple of tuples) {
		if (tuple.codec === "morphir-json") {
			addUnique(include, "mep.0_2.model-transport.json");
		} else if (tuple.codec === "ion-binary") {
			addUnique(include, "mep.0_2.model-transport.ion");
		}
	}

	if (
		caps.modelAccess?.supported === true ||
		(Array.isArray(caps.modelAccess?.tuples) && caps.modelAccess.tuples.length > 0)
	) {
		addUnique(include, "mep.0_2.model-access");
	}

	const projectRole = (role: "frontend" | "backend", areas: Readonly<Record<string, MepFeatureSupport>> | undefined): void => {
		if (!areas) return;
		for (const [area, spec] of Object.entries(areas)) {
			if (spec.support === "full" || spec.support === "partial") {
				addUnique(include, `ext.${role}.ir.feature.${area}`);
				for (const excludedTag of spec.without ?? []) {
					addUnique(exclude, `ext.${role}.ir.feature.${area}.${excludedTag}`);
				}
			}
		}
	};

	projectRole("frontend", caps.frontend?.lowers);
	projectRole("backend", caps.backend?.accepts);

	return { include, exclude };
}

if (import.meta.main) {
	const root = resolve(import.meta.dir, "..");
	const registry = parseCapabilityRegistry(readFileSync(resolve(root, "spec/mck/capabilities.toml"), "utf8"));
	const vectors = JSON.parse(readFileSync(resolve(root, "spec/mck/capability-vectors.json"), "utf8")) as {
		claimMatchingVectors: {
			id: string;
			claims: CapabilityClaimSet;
			queries?: { id: string; expected: boolean }[];
			cases?: { requires: string[]; expectedRequired: boolean }[];
		}[];
		mepDescribeProjectionVectors: {
			id: string;
			describe: MepDescribeInput;
			expectedClaims: CapabilityClaimSet;
		}[];
	};

	for (const vec of vectors.claimMatchingVectors) {
		for (const q of vec.queries ?? []) {
			const actual = isCapabilityClaimed(vec.claims, q.id);
			if (actual !== q.expected) {
				throw new Error(`vector ${vec.id}: query ${q.id} expected ${q.expected}, got ${actual}`);
			}
		}
		for (const c of vec.cases ?? []) {
			const actual = isCaseRequired(vec.claims, c.requires);
			if (actual !== c.expectedRequired) {
				throw new Error(`vector ${vec.id}: case requires=${c.requires.join(",")} expected ${c.expectedRequired}, got ${actual}`);
			}
		}
	}

	for (const vec of vectors.mepDescribeProjectionVectors) {
		const actual = projectMepDescribeToClaims(vec.describe);
		if (JSON.stringify(actual) !== JSON.stringify(vec.expectedClaims)) {
			throw new Error(`mep vector ${vec.id} mismatch:\nexpected: ${JSON.stringify(vec.expectedClaims)}\nactual:   ${JSON.stringify(actual)}`);
		}
	}

	console.log(
		`ok: ${registry.length} registered capabilities, ${vectors.claimMatchingVectors.length} claim vectors, ${vectors.mepDescribeProjectionVectors.length} MEP projection vectors`,
	);
}

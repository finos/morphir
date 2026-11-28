#!/usr/bin/env bun
// Copyright 2026 FINOS
// SPDX-License-Identifier: Apache-2.0
//
// Verifies that the derived JSON Schema projections under
// website/static/schemas/mck/0.1.0-preview.1/ match the compiled Morphir IR
// contract model (spec/mck/contract/morphir-ir.json) with zero field or enum
// drift, and enforces exact prerelease `$schema` URL matching.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const CONTRACT_FAMILY_VERSION = "0.1.0-preview.1";
export const SCHEMA_BASE_URL = `https://morphir.finos.org/schemas/mck/${CONTRACT_FAMILY_VERSION}`;

interface IrRecordField {
	readonly wireName: string;
	readonly optional: boolean;
}

interface MorphirIrDocument {
	readonly formatVersion: number;
	readonly distribution: {
		readonly Library: {
			readonly packageName: string;
			readonly def: {
				readonly modules: Record<
					string,
					{
						readonly Public?: {
							readonly types?: Record<string, { readonly Public?: Record<string, unknown> }>;
						};
					}
				>;
			};
		};
	};
}

interface JsonSchemaObject {
	readonly $id?: string;
	readonly required?: readonly string[];
	readonly properties?: Record<string, Record<string, unknown>>;
	readonly $defs?: Record<string, JsonSchemaObject>;
	readonly enum?: readonly string[];
}

export function kebabToWireName(kebab: string): string {
	if (kebab === "schema") return "$schema";
	return kebab.replace(/-([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

function isMaybeType(typeExp: unknown): boolean {
	if (!typeExp || typeof typeExp !== "object") return false;
	const ref = (typeExp as { Reference?: { fqname?: string } }).Reference;
	return typeof ref?.fqname === "string" && ref.fqname.toLowerCase().endsWith(":maybe#maybe");
}

export function extractRecordFieldsFromIr(
	ir: MorphirIrDocument,
	moduleName: string,
	typeName: string,
): IrRecordField[] {
	const mod = ir.distribution.Library.def.modules[moduleName]?.Public;
	if (!mod?.types?.[typeName]?.Public) {
		throw new Error(`Morphir IR missing type ${moduleName}#${typeName}`);
	}
	const def = mod.types[typeName]!.Public as {
		TypeAliasDefinition?: { typeExp?: { Record?: { fields?: Record<string, unknown> } } };
	};
	const fields = def.TypeAliasDefinition?.typeExp?.Record?.fields;
	if (!fields) {
		throw new Error(`Morphir IR type ${moduleName}#${typeName} is not a Record TypeAliasDefinition`);
	}
	return Object.entries(fields).map(([kebab, typeExp]) => ({
		wireName: kebabToWireName(kebab),
		optional: isMaybeType(typeExp),
	}));
}

export function extractEnumCasesFromIr(
	ir: MorphirIrDocument,
	moduleName: string,
	typeName: string,
): string[] {
	const mod = ir.distribution.Library.def.modules[moduleName]?.Public;
	if (!mod?.types?.[typeName]?.Public) {
		throw new Error(`Morphir IR missing type ${moduleName}#${typeName}`);
	}
	const def = mod.types[typeName]!.Public as {
		CustomTypeDefinition?: { constructors?: Record<string, unknown> };
	};
	const constructors = def.CustomTypeDefinition?.constructors;
	if (!constructors) {
		throw new Error(`Morphir IR type ${moduleName}#${typeName} is not a CustomTypeDefinition`);
	}
	return Object.keys(constructors);
}

export function compareRecordWithSchema(
	label: string,
	irFields: readonly IrRecordField[],
	schemaObj: JsonSchemaObject,
): string[] {
	const errors: string[] = [];
	const schemaProps = Object.keys(schemaObj.properties ?? {});
	const schemaReq = new Set(schemaObj.required ?? []);
	const irWireNames = irFields.map((f) => f.wireName);

	for (const f of irFields) {
		if (!schemaProps.includes(f.wireName)) {
			errors.push(`${label}: missing property '${f.wireName}' from Morphir contract`);
		}
		if (!f.optional && !schemaReq.has(f.wireName)) {
			errors.push(`${label}: required Morphir field '${f.wireName}' is not required in schema`);
		}
		if (f.optional && schemaReq.has(f.wireName)) {
			errors.push(`${label}: optional Morphir field '${f.wireName}' is marked required in schema`);
		}
	}

	for (const prop of schemaProps) {
		if (!irWireNames.includes(prop)) {
			errors.push(`${label}: extra schema property '${prop}' not present in Morphir contract`);
		}
	}

	return errors;
}

export function compareEnumWithSchema(
	label: string,
	irCases: readonly string[],
	schemaEnum: readonly string[] | undefined,
): string[] {
	const errors: string[] = [];
	if (!Array.isArray(schemaEnum)) {
		return [`${label}: schema property is missing enum array`];
	}
	const expected = [...irCases].sort();
	const actual = [...schemaEnum].sort();
	if (JSON.stringify(expected) !== JSON.stringify(actual)) {
		errors.push(`${label}: enum mismatch; Morphir=[${expected.join(", ")}] vs schema=[${actual.join(", ")}]`);
	}
	return errors;
}

export function checkExactSchemaUrl(document: Record<string, unknown>, expectedUrl: string): string | null {
	const keys = Object.keys(document);
	if (keys.length === 0 || keys[0] !== "$schema") {
		return `"$schema" must be the first member of the document`;
	}
	if (document.$schema !== expectedUrl) {
		return `expected exact "$schema" URL "${expectedUrl}", got "${String(document.$schema)}"`;
	}
	return null;
}

export function verifyContractDrift(repoRoot: string): string[] {
	const ir = JSON.parse(readFileSync(resolve(repoRoot, "spec/mck/contract/morphir-ir.json"), "utf8")) as MorphirIrDocument;
	const errors: string[] = [];

	if (ir.formatVersion !== 4 || ir.distribution?.Library?.packageName !== "morphir/mck") {
		errors.push("spec/mck/contract/morphir-ir.json must be IR v4 Library package 'morphir/mck'");
		return errors;
	}

	const loadSchema = (name: string): JsonSchemaObject => {
		const schemaPath = resolve(repoRoot, `website/static/schemas/mck/${CONTRACT_FAMILY_VERSION}/${name}.schema.json`);
		const schema = JSON.parse(readFileSync(schemaPath, "utf8")) as JsonSchemaObject;
		const expectedId = `${SCHEMA_BASE_URL}/${name}.schema.json`;
		if (schema.$id !== expectedId) {
			errors.push(`${name}.schema.json: $id must be "${expectedId}", got "${String(schema.$id)}"`);
		}
		if (schema.required?.[0] !== "$schema") {
			errors.push(`${name}.schema.json: "$schema" must be first in required[]`);
		}
		const schemaProp = schema.properties?.["$schema"];
		if (schemaProp?.const !== expectedId) {
			errors.push(`${name}.schema.json: properties.$schema.const must equal "${expectedId}"`);
		}
		return schema;
	};

	const claims = loadSchema("claims");
	const index = loadSchema("index");
	const observations = loadSchema("observations");
	const report = loadSchema("report");

	const recordBindings: [string, string, string, JsonSchemaObject | undefined][] = [
		["claims.root", "capabilities", "capability-claim-set", claims],
		["index.root", "workspace", "prepared-index", index],
		["index.preparedCase", "workspace", "prepared-case", index.$defs?.preparedCase],
		["index.preparedInputFile", "workspace", "prepared-input-file", index.$defs?.preparedInputFile],
		["index.metaEntry", "document", "meta-entry", index.$defs?.metaEntry],
		["observations.root", "workspace", "observations-document", observations],
		["observations.targetIdentity", "workspace", "target-identity", observations.$defs?.targetIdentity],
		["observations.observationRecord", "workspace", "observation-record", observations.$defs?.observationRecord],
		["observations.observedDiagnostic", "workspace", "observed-diagnostic", observations.$defs?.observedDiagnostic],
		["observations.observedEvent", "workspace", "observed-event", observations.$defs?.observedEvent],
		["report.root", "report", "verification-report", report],
		["report.verificationSummary", "report", "verification-summary", report.$defs?.verificationSummary],
		["report.capabilitySummary", "capabilities", "capability-summary", report.$defs?.capabilitySummary],
		["report.caseResult", "report", "case-result", report.$defs?.caseResult],
	];

	for (const [label, mod, typeName, schemaObj] of recordBindings) {
		if (!schemaObj) {
			errors.push(`${label}: missing schema definition`);
			continue;
		}
		errors.push(...compareRecordWithSchema(label, extractRecordFieldsFromIr(ir, mod, typeName), schemaObj));
	}

	const enumBindings: [string, string, string, readonly string[] | undefined][] = [
		[
			"index.preparedInputFile.encoding",
			"document",
			"payload-encoding",
			index.$defs?.preparedInputFile?.properties?.encoding?.enum as readonly string[] | undefined,
		],
		[
			"observations.targetIdentity.kind",
			"workspace",
			"target-kind",
			observations.$defs?.targetIdentity?.properties?.kind?.enum as readonly string[] | undefined,
		],
		[
			"observations.observationRecord.status",
			"workspace",
			"observation-status",
			observations.$defs?.observationRecord?.properties?.status?.enum as readonly string[] | undefined,
		],
		[
			"report.caseResult.verdict",
			"report",
			"case-verdict",
			report.$defs?.caseResult?.properties?.verdict?.enum as readonly string[] | undefined,
		],
	];

	for (const [label, mod, typeName, schemaEnum] of enumBindings) {
		errors.push(...compareEnumWithSchema(label, extractEnumCasesFromIr(ir, mod, typeName), schemaEnum));
	}

	return errors;
}

if (import.meta.main) {
	const root = resolve(import.meta.dir, "..");
	const errors = verifyContractDrift(root);
	if (errors.length > 0) {
		for (const err of errors) console.error(`error: ${err}`);
		process.exit(1);
	}
	console.log(`ok: derived JSON Schemas match compiled Morphir contract IR (${CONTRACT_FAMILY_VERSION})`);
}

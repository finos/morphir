// Copyright 2026 FINOS
// SPDX-License-Identifier: Apache-2.0
//
// Reusable MCK vNext driver for MEP 0.2.0-draft.1 frontend compilation checks.
// Follows the normative MEP wire contract (spec/mep/smithy/model/handshake.smithy
// and model-transport.smithy): describe -> initialize -> initialized ->
// compileModel -> extract decoded payload bytes -> shutdown -> exit.

const BASE64_ALPHABET =
	"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function decodeBase64Strict(content) {
	if (typeof content !== "string" || content.length % 4 !== 0) {
		throw new Error("model.payload.content must be padded RFC 4648 base64");
	}
	if (content.length === 0) return new Uint8Array(0);
	const padding = content.endsWith("==") ? 2 : content.endsWith("=") ? 1 : 0;
	const outLen = (content.length / 4) * 3 - padding;
	const out = new Uint8Array(outLen);
	let o = 0;
	for (let i = 0; i < content.length; i += 4) {
		const c0 = BASE64_ALPHABET.indexOf(content[i]);
		const c1 = BASE64_ALPHABET.indexOf(content[i + 1]);
		const c2 = content[i + 2] === "=" ? 0 : BASE64_ALPHABET.indexOf(content[i + 2]);
		const c3 = content[i + 3] === "=" ? 0 : BASE64_ALPHABET.indexOf(content[i + 3]);
		if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) {
			throw new Error("model.payload.content contains non-base64 characters");
		}
		const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
		if (o < outLen) out[o++] = (triple >> 16) & 0xff;
		if (o < outLen) out[o++] = (triple >> 8) & 0xff;
		if (o < outLen) out[o++] = triple & 0xff;
	}
	return out;
}

function normalizeSha256Hex(digest) {
	if (typeof digest === "string") {
		const hex = digest.startsWith("sha256-") ? digest.slice(7) : digest;
		if (/^[0-9a-f]{64}$/.test(hex)) return hex;
	}
	return "0000000000000000000000000000000000000000000000000000000000000000";
}

export function run(ctx) {
	const work = ctx.sandbox.create();
	ctx.kit.materializeInputs(work.path("project"));

	const timeoutMs = ctx.meta.timeoutMs ?? 10000;
	const protocolVersions = ctx.meta.protocolVersions ?? ["0.2.0-draft.1"];
	const languageId = ctx.meta.languageId ?? "python";
	const packageName = ctx.meta.packageName ?? "mck/generic";
	const irVersion = ctx.meta.irVersion ?? "4.0.0";
	const profile = ctx.meta.profile ?? "morphir-ir";
	const codec = ctx.meta.codec ?? "morphir-json";
	const envelopeVersion = ctx.meta.envelopeVersion ?? "0.1.0-draft.1";
	const sourcePaths = ctx.meta.sourceDocuments ?? ["main.py"];
	const outputTuple = {
		operation: "morphir.frontend.compileModel",
		profile,
		codec,
		envelopeVersion,
		irVersion,
	};
	const hostLimits = {
		maxEncodedBytes: ctx.meta.maxEncodedBytes ?? 1048576,
		maxDecodedBytes: ctx.meta.maxDecodedBytes ?? 524288,
		maxDepth: ctx.meta.maxDepth ?? 64,
		maxNodes: ctx.meta.maxNodes ?? 8192,
	};

	const documents = sourcePaths.map((relPath) => ({
		uri: relPath,
		languageId,
		version: 1,
		text: work.readText(`project/${relPath}`),
	}));
	const contextDigest = normalizeSha256Hex(work.treeDigest("project"));

	const session = ctx.mep.connect(ctx.target, { timeoutMs });
	try {
		const describe = session.request("morphir.extension.describe", {
			protocolVersions,
		});
		ctx.observe("describe", describe);

		const init = session.request("morphir.initialize", {
			protocolVersions,
			host: {
				kind: "cli",
				name: "morphir-mck",
				version: "0.1.0-preview.1",
			},
			modelTransport: {
				tuples: [outputTuple],
				limits: hostLimits,
				guarantees: [],
			},
		});
		ctx.observe("initialize", init);
		session.notify("morphir.initialized", {});

		const compiled = session.request("morphir.frontend.compileModel", {
			languageId,
			sources: { documents },
			package: { name: packageName },
			dependencies: [],
			options: {
				typesOnly: ctx.meta.typesOnly ?? false,
				irVersion,
			},
			contextDigest,
			output: outputTuple,
		});
		ctx.observe("compile", compiled);

		const result = compiled && compiled.result ? compiled.result : compiled;
		const model = result && result.model ? result.model : null;
		const payload = model && model.payload ? model.payload : null;
		if (result && result.success === true && payload && typeof payload.content === "string") {
			if (model.envelopeVersion !== envelopeVersion) {
				throw new Error(`unexpected model.envelopeVersion: ${String(model.envelopeVersion)}`);
			}
			if (payload.codec !== codec) {
				throw new Error(`unexpected model.payload.codec: ${String(payload.codec)}`);
			}
			if (payload.layout !== "single-document") {
				throw new Error(`unexpected model.payload.layout: ${String(payload.layout)}`);
			}
			const decoded = decodeBase64Strict(payload.content);
			if (
				typeof payload.decodedByteLength === "number" &&
				decoded.length !== payload.decodedByteLength
			) {
				throw new Error(
					`model.payload.decodedByteLength mismatch: declared ${payload.decodedByteLength}, decoded ${decoded.length}`,
				);
			}
			ctx.actual.writeBytes("ir.json", decoded);
		}

		const shutdown = session.request("morphir.shutdown", {});
		ctx.observe("shutdown", shutdown);
		session.notify("morphir.exit", {});
	} finally {
		const exit = session.close({ graceMs: 5000 });
		ctx.observe("exit", exit);
	}
}

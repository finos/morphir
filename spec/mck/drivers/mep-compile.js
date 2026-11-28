// Copyright 2026 FINOS
// SPDX-License-Identifier: Apache-2.0
//
// Reusable MCK vNext driver for MEP frontend compilation capability checks.
// Observes describe claims, initialize negotiation, compileModel result, and
// clean shutdown/exit without ever accessing #!expect data.

export function run(ctx) {
	const work = ctx.sandbox.create();
	ctx.kit.materializeInputs(work.path("project"));

	const timeoutMs = ctx.meta.timeoutMs ?? 10000;
	const session = ctx.mep.connect(ctx.target, { timeoutMs });
	try {
		const describe = session.request("morphir.extension.describe", {
			protocolVersions: ctx.meta.protocolVersions ?? ["0.2.0-draft.1"],
		});
		ctx.observe("describe", describe);

		const init = session.request("morphir.initialize", {
			protocolVersion: ctx.meta.protocolVersion ?? "0.2.0-draft.1",
			capabilities: ctx.meta.hostOffer ?? {},
		});
		ctx.observe("initialize", init);

		const compiled = session.request("morphir.frontend.compileModel", {
			root: work.path("project"),
			irVersion: ctx.meta.irVersion ?? "4.0.0",
		});
		ctx.observe("compile", compiled);

		if (compiled && compiled.result && compiled.result.modelBytes) {
			ctx.actual.writeBytes("ir.json", compiled.result.modelBytes);
		} else if (compiled && compiled.result && compiled.result.model) {
			ctx.actual.writeText("ir.json", JSON.stringify(compiled.result.model));
		}

		const shutdown = session.request("morphir.shutdown", {});
		ctx.observe("shutdown", shutdown);
		session.notify("morphir.exit", {});
	} finally {
		const exit = session.close({ graceMs: 5000 });
		ctx.observe("exit", exit);
	}
}

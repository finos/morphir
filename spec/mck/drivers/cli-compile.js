// Copyright 2026 FINOS
// SPDX-License-Identifier: Apache-2.0
//
// Reusable MCK vNext driver for Morphir CLI `compile --json` runtime checks.
// Stages project files in an isolated sandbox, invokes the caller-selected CLI
// executable without a shell, captures stdout/stderr/exit status, and writes
// the generated IR artifact to actual/ir.json when compilation succeeds.

export function run(ctx) {
	const work = ctx.sandbox.create();
	const projectDir = work.path("project");
	const outDir = work.path("out");
	ctx.kit.materializeInputs(projectDir);

	const irVersion = ctx.meta.irVersion ?? "4";
	const args = [
		...(ctx.target.args ?? []),
		"compile",
		"--project",
		projectDir,
		"--ir-version",
		String(irVersion),
		"--output",
		outDir,
		"--json",
	];

	const proc = ctx.process.spawn(ctx.target.path, args, {
		cwd: projectDir,
		timeoutMs: ctx.meta.timeoutMs ?? 30000,
	});
	const result = proc.waitExit();
	ctx.observe("cli", {
		exitCode: result.exitCode,
		stdout: result.stdout,
		stderr: result.stderr,
	});

	const lines = (result.stdout || "")
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
	const lastLine = lines.length > 0 ? lines[lines.length - 1] : null;
	if (lastLine) {
		try {
			const completed = JSON.parse(lastLine);
			ctx.observe("completed", completed);
			if (completed && completed.report && completed.report.success) {
				const irBytes = work.readBytes("out/morphir-ir.json");
				ctx.actual.writeBytes("ir.json", irBytes);
			}
		} catch (err) {
			ctx.observe("parseError", { message: String(err) });
		}
	}
}

namespace Morphir.Mck

module Report =
    type CaseVerdict =
        | Pass
        | Fail
        | NotClaimed
        | Error
        | UnderClaim

    type CaseResult =
        { CaseId: string
          Requires: Capabilities.CapabilityId list
          Verdict: CaseVerdict
          Message: string option
          Diff: string option
          Diagnostics: Workspace.ObservedDiagnostic list }

    type VerificationSummary =
        { Total: int
          Passed: int
          Failed: int
          NotClaimed: int
          Errors: int
          UnderClaims: int }

    type VerificationReport =
        { Schema: string
          ContractFamilyVersion: string
          KitDigest: string
          Target: Workspace.TargetIdentity
          Claims: Capabilities.CapabilityClaimSet
          Qualified: bool
          Summary: VerificationSummary
          Capabilities: Capabilities.CapabilitySummary list
          Results: CaseResult list }

    let reportSchemaUrl =
        "https://morphir.finos.org/schemas/mck/0.1.0-preview.1/report.schema.json"

    let isReportQualified (summary: VerificationSummary) : bool =
        summary.Passed > 0 && summary.Failed = 0 && summary.Errors = 0

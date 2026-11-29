namespace Morphir.Mck

module Capabilities =
    type CapabilityNamespace =
        | IrCodec
        | IrFeature
        | Mep
        | ExtensionRole
        | Runtime

    type CapabilityId =
        | CapabilityId of string

    type CapabilityEntry =
        { Id: CapabilityId
          Namespace: CapabilityNamespace
          Description: string }

    type CapabilityClaimSet =
        { Schema: string
          Include: CapabilityId list
          Exclude: CapabilityId list
          Critical: string list option }

    type CapabilitySummary =
        { Id: CapabilityId
          Claimed: bool
          RequiredCount: int
          PassedCount: int
          FailedCount: int
          SkippedCount: int
          UnderClaimCount: int
          Qualified: bool }

    let contractFamilyVersion = "0.1.0-preview.1"

    let claimsSchemaUrl =
        "https://morphir.finos.org/schemas/mck/0.1.0-preview.1/claims.schema.json"

    let valueOf (CapabilityId raw) = raw

    let isQualified (summary: CapabilitySummary) : bool =
        summary.Claimed
        && summary.RequiredCount > 0
        && summary.FailedCount = 0
        && summary.SkippedCount = 0

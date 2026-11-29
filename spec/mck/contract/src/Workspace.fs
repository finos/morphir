namespace Morphir.Mck

module Workspace =
    type PreparedInputFile =
        { LogicalPath: string
          MaterializedPath: string
          Encoding: Document.PayloadEncoding }

    type PreparedCase =
        { CaseId: string
          Title: string
          Requires: Capabilities.CapabilityId list
          Operation: string option
          Driver: string option
          Node: string option
          IrVersion: string option
          Parameters: Document.MetaEntry list
          Inputs: PreparedInputFile list }

    type PreparedIndex =
        { Schema: string
          KitDigest: string
          Claims: Capabilities.CapabilityClaimSet
          Cases: PreparedCase list }

    type ObservationStatus =
        | Ok
        | Error
        | Timeout
        | SandboxRefused

    type ObservedDiagnostic =
        { Code: string
          Stage: string option
          Cursor: string option
          Message: string }

    type ObservedEvent =
        { Name: string
          PayloadJson: string }

    type ObservationRecord =
        { CaseId: string
          Status: ObservationStatus
          OutputPath: string option
          OutputDir: string option
          Diagnostics: ObservedDiagnostic list
          Events: ObservedEvent list
          ErrorMessage: string option }

    type TargetKind =
        | LibraryBinding
        | Executable
        | WasmModule

    type TargetIdentity =
        { Kind: TargetKind
          Name: string
          Path: string option
          Arguments: string list }

    type ObservationsDocument =
        { Schema: string
          KitDigest: string
          Target: TargetIdentity
          Claims: Capabilities.CapabilityClaimSet
          Records: ObservationRecord list }

    let indexSchemaUrl =
        "https://morphir.finos.org/schemas/mck/0.1.0-preview.1/index.schema.json"

    let observationsSchemaUrl =
        "https://morphir.finos.org/schemas/mck/0.1.0-preview.1/observations.schema.json"

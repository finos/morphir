namespace Morphir.Mck

module Document =
    type DirectiveKind =
        | Defaults
        | Case
        | Markdown
        | Meta
        | In
        | Expect
        | Script
        | End

    type WhitespaceMode =
        | Prose
        | Structured
        | ExactPayload

    type PayloadEncoding =
        | Utf8
        | Hex

    type LineEnding =
        | Lf
        | Crlf

    type CompareMode =
        | Exact
        | Json
        | IrSemantic
        | Ion
        | Diagnostic

    type PayloadSource =
        | Inline of string
        | ExternalRef of string

    type PayloadBlock =
        { Path: string
          Source: PayloadSource
          Encoding: PayloadEncoding
          LineEnding: LineEnding
          NoEofNewline: bool
          Compare: CompareMode option }

    type MetaEntry =
        { Key: string
          Value: string }

    type CaseMeta =
        { Requires: Capabilities.CapabilityId list
          Operation: string option
          Driver: string option
          Node: string option
          IrVersion: string option
          Parameters: MetaEntry list }

    type MckCase =
        { Id: string
          Title: string
          Description: string option
          Meta: CaseMeta
          Inputs: PayloadBlock list
          Expectations: PayloadBlock list
          InlineScript: string option }

    type MckFile =
        { Path: string
          Description: string option
          Defaults: CaseMeta option
          Cases: MckCase list }

    let whitespaceModeOf (kind: DirectiveKind) : WhitespaceMode =
        match kind with
        | Case -> Prose
        | Markdown -> Prose
        | Defaults -> Structured
        | Meta -> Structured
        | Script -> Structured
        | End -> Structured
        | In -> ExactPayload
        | Expect -> ExactPayload

/** Where a server reads one of its keys. The value itself never crosses the protocol. */
export interface McpKeyRow {
    name: string
    from: string
    key: string
    /** False: the key may be used elsewhere, a provider's key for one. */
    ownKey: boolean
    /** Absent for a server a project file names: no key is looked up for it. */
    resolves?: boolean
}

export interface McpWarning {
    field: string
    /** `hidden-characters`, `non-ascii-letters` or `hidden-secret`. */
    reason: string
}

/** What the engine says one server is: what would run, or where data would go. */
export type McpStatement = {
    name: string
    warnings: McpWarning[]
    digest: string
} & (
    | {
          kind: 'program'
          command: string
          args: string[]
          folder: string
          foundAt?: string
          /** `false`: the program is not there. Absent: an engine that does not say. */
          found?: boolean
          /** A folder put first on the server's `PATH`. */
          pathAdds?: string
          alsoPassed: string[]
          /** Those of `alsoPassed` the engine calls usual system settings. */
          usualSettings?: string[]
          env: McpKeyRow[]
      }
    | {
          kind: 'web'
          url: string
          /** `this-computer`, `local-network` or `internet`, read from the address as written. */
          reach: string
          encrypted: boolean
          signIn: boolean
          headers: McpKeyRow[]
      }
)

/** How a server in use stands. `unknown`: the key store could not be read. */
export type McpSignInState = 'signed-in' | 'needed' | 'not-used' | 'unknown'

/** How a sign-in ended. `error` is one line in the engine's words. */
export type McpSignInResult =
    | { ok: true }
    | {
          ok: false
          reason: 'cancelled' | 'timed-out' | 'failed'
          error: string
          needs?: 'client-id'
      }

/** A configured server: its statement, and which file it comes from. */
export type McpServerRow = McpStatement & {
    layer: string
    editable: boolean
    used: boolean
    sameNameAsUsed?: boolean
    /** Absent for a server not in use, and from an engine that does not say. */
    signInState?: McpSignInState
}

export interface McpList {
    servers: McpServerRow[]
    truncated: boolean
    /** The folder's own settings file could not be read. */
    projectProblem?: string
}

export type McpKeyRef = { keyring: string; chosen?: true } | { env: string; chosen?: true }

/** One change to the servers: the whole of how it is reached, or its removal. */
export type McpEntry =
    | { name: string; command: string; args?: string[]; env?: Record<string, McpKeyRef> }
    /** `signIn` absent: whether it signs in stays as it is. */
    | { name: string; url: string; headers?: Record<string, McpKeyRef>; signIn?: boolean }
    | { name: string; remove: true }

export type McpTestRequest = { name: string } & ({ planId: string } | { digest: string })

export interface McpTestResult {
    ok: boolean
    /** Why it failed, one line. */
    error?: string
    /** What a server that turned the engine away is waiting for. */
    needs?: 'sign-in' | 'key'
    /** Somebody stopped it: it says nothing about the server. */
    cancelled?: true
    /** The server did not answer in time; it may only be slow to start. */
    timedOut?: true
    /** Text a server wrote: shown as text only. */
    tools: { name: string; description: string }[]
    /** Tools the server offered that SAYA left out. */
    dropped: string[]
}

export type WebSearchChange =
    { provider: 'searxng' | 'brave'; endpoint?: string; keyName?: string } | { remove: true }

export interface WebSearchStatus {
    provider: string
    endpoint: string
    key?: { kind: string; name?: string; resolves?: boolean }
    layer: string
    editable: boolean
}

export interface WebSearchTest {
    ok: boolean
    results?: number
    error?: string
}

/** Every error this package throws extends AcpClientError and carries a stable `kind`. */
export type AcpErrorKind =
    | 'rpc'
    | 'timeout'
    | 'aborted'
    | 'transport_closed'
    | 'protocol'
    | 'limit'
    | 'incompatible_engine'
    | 'capability_missing'

export class AcpClientError extends Error {
    readonly kind: AcpErrorKind
    constructor(kind: AcpErrorKind, message: string) {
        super(message)
        this.name = new.target.name
        this.kind = kind
    }
}

/** The engine answered a request with a JSON-RPC error. The code and data are shown verbatim. */
export class RpcError extends AcpClientError {
    readonly code: number
    readonly data: unknown
    readonly method: string
    /** The engine's own words, without the method and code added to `message`. */
    readonly detail: string
    constructor(method: string, code: number, message: string, data?: unknown) {
        super('rpc', `${method}: ${message} (${code})`)
        this.detail = message
        this.method = method
        this.code = code
        this.data = data
    }
}

export class RequestTimeoutError extends AcpClientError {
    readonly method: string
    readonly timeoutMs: number
    constructor(method: string, timeoutMs: number) {
        super('timeout', `${method}: no response within ${timeoutMs} ms`)
        this.method = method
        this.timeoutMs = timeoutMs
    }
}

export class AbortedError extends AcpClientError {
    readonly method: string
    constructor(method: string) {
        super('aborted', `${method}: aborted by the caller`)
        this.method = method
    }
}

export class TransportClosedError extends AcpClientError {
    constructor(reason?: string) {
        super('transport_closed', reason ? `transport closed: ${reason}` : 'transport closed')
    }
}

/** A message that is not valid JSON-RPC, or a required shape that is malformed. */
export class ProtocolError extends AcpClientError {
    readonly method: string | undefined
    constructor(message: string, method?: string) {
        super('protocol', method ? `${method}: ${message}` : message)
        this.method = method
    }
}

/** A bound was hit: line size, in-flight requests, queued events. */
export class LimitError extends AcpClientError {
    constructor(message: string) {
        super('limit', message)
    }
}

export class IncompatibleEngineError extends AcpClientError {
    readonly engineProtocolVersion: number
    readonly supportedMin: number
    readonly supportedMax: number
    readonly engineVersion: string | undefined
    constructor(engine: number, min: number, max: number, engineVersion?: string) {
        super(
            'incompatible_engine',
            `engine speaks protocol ${engine}; this app supports ${min}..${max}`
        )
        this.engineProtocolVersion = engine
        this.supportedMin = min
        this.supportedMax = max
        this.engineVersion = engineVersion
    }
}

/** A feature was used that the engine did not advertise during initialize. */
export class CapabilityError extends AcpClientError {
    readonly capability: string
    constructor(capability: string) {
        super('capability_missing', `the engine does not advertise ${capability}`)
        this.capability = capability
    }
}

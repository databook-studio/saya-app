/** Placeholders the engine's transcripts use for values that differ per run. */
export const CONCRETE: Readonly<Record<string, string>> = {
    '<session>': 'sess-replay-1',
    '<folder>': '/replay/work',
    '<version>': '0.0.0-replay',
    '<port>': '4510',
}
export const ELIDED = '<elided>'
/** Elided members that are one string on the wire (the rest are lists). */
const ELIDED_TEXT: Readonly<Record<string, string>> = {
    defaultModel: 'elided-model',
    currentValue: 'elided-model',
}

const replaceText = (text: string): string =>
    Object.entries(CONCRETE).reduce((acc, [name, value]) => acc.split(name).join(value), text)

/** The frame as the agent says it: placeholders made concrete, elided values empty arrays. */
export function concretize(value: unknown): unknown {
    if (typeof value === 'string') return value === ELIDED ? [] : replaceText(value)
    if (Array.isArray(value)) return value.map(concretize)
    if (typeof value === 'object' && value !== null) {
        return Object.fromEntries(
            Object.entries(value).map(([k, v]) => [
                k,
                v === ELIDED && k in ELIDED_TEXT ? ELIDED_TEXT[k] : concretize(v),
            ])
        )
    }
    return value
}

/** Compares the client's real frame to the recorded one. Returns the first difference. */
export function diff(expected: unknown, actual: unknown, path = '$'): string | undefined {
    if (typeof expected === 'string') {
        if (expected === ELIDED) return undefined
        return replaceText(expected) === actual
            ? undefined
            : `${path}: expected ${JSON.stringify(replaceText(expected))}, got ${JSON.stringify(actual)}`
    }
    if (Array.isArray(expected)) {
        if (!Array.isArray(actual) || actual.length !== expected.length) {
            return `${path}: expected an array of ${expected.length}, got ${JSON.stringify(actual)}`
        }
        for (let i = 0; i < expected.length; i += 1) {
            const d = diff(expected[i], actual[i], `${path}[${i}]`)
            if (d) return d
        }
        return undefined
    }
    if (typeof expected === 'object' && expected !== null) {
        if (typeof actual !== 'object' || actual === null || Array.isArray(actual)) {
            return `${path}: expected an object, got ${JSON.stringify(actual)}`
        }
        const want = expected as Record<string, unknown>
        const have = actual as Record<string, unknown>
        for (const key of new Set([...Object.keys(want), ...Object.keys(have)])) {
            if (!(key in want)) return `${path}.${key}: unexpected key in the client's frame`
            if (!(key in have)) return `${path}.${key}: missing from the client's frame`
            const d = diff(want[key], have[key], `${path}.${key}`)
            if (d) return d
        }
        return undefined
    }
    return expected === actual
        ? undefined
        : `${path}: expected ${String(expected)}, got ${String(actual)}`
}

import { isObj, Reader } from '../protocol/guards'
import { strings } from './setup-parse'
import type {
    McpKeyRow,
    McpList,
    McpServerRow,
    McpSignInState,
    McpStatement,
    McpTestResult,
    WebSearchStatus,
    WebSearchTest,
} from './mcp-types'

const flag = (o: Record<string, unknown>, key: string) => o[key] === true

const SIGN_IN: readonly McpSignInState[] = ['signed-in', 'needed', 'not-used', 'unknown']

function keyRows(r: Reader, list: unknown[], at: string): McpKeyRow[] {
    return list.map((item, i) => {
        const where = `${at}[${i}]`
        const o = r.obj(item, where)
        const row: McpKeyRow = {
            name: r.str(o, 'name', where),
            from: r.str(o, 'from', where),
            key: r.str(o, 'key', where),
            // Anything but a plain yes is treated as a key that may be used elsewhere.
            ownKey: flag(o, 'ownKey'),
        }
        if (typeof o.resolves === 'boolean') row.resolves = o.resolves
        return row
    })
}

export function parseStatement(r: Reader, item: unknown, at: string): McpStatement {
    const o = r.obj(item, at)
    const kind = r.oneOf(o, 'kind', at, ['program', 'web'] as const)
    const common = {
        name: r.str(o, 'name', at),
        digest: r.str(o, 'digest', at),
        warnings: (r.optArr(o, 'warnings', at) ?? []).map((w, i) => {
            const where = `${at}.warnings[${i}]`
            const row = r.obj(w, where)
            return { field: r.str(row, 'field', where), reason: r.str(row, 'reason', where) }
        }),
    }
    if (kind === 'web')
        return {
            ...common,
            kind,
            url: r.str(o, 'url', at),
            reach: r.optStr(o, 'reach', at) ?? 'internet',
            encrypted: flag(o, 'encrypted'),
            signIn: flag(o, 'signIn'),
            headers: keyRows(r, r.optArr(o, 'headers', at) ?? [], `${at}.headers`),
        }
    const program: McpStatement = {
        ...common,
        kind,
        command: r.str(o, 'command', at),
        args: strings(r.optArr(o, 'args', at)),
        folder: r.optStr(o, 'folder', at) ?? '',
        alsoPassed: strings(r.optArr(o, 'alsoPassed', at)),
        env: keyRows(r, r.optArr(o, 'env', at) ?? [], `${at}.env`),
    }
    const usual = r.optArr(o, 'usualSettings', at)
    if (usual) program.usualSettings = program.alsoPassed.filter(name => usual.includes(name))
    const found = r.optStr(o, 'foundAt', at)
    if (found !== undefined) program.foundAt = found
    if (typeof o.found === 'boolean') program.found = o.found
    const adds = r.optStr(o, 'pathAdds', at)
    if (adds !== undefined) program.pathAdds = adds
    return program
}

export function parseMcpList(method: string, value: unknown): McpList {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    const out: McpList = {
        truncated: flag(o, 'truncated'),
        servers: r.arr(o, 'servers', 'result').map((item, i) => {
            const at = `result.servers[${i}]`
            const row = r.obj(item, at)
            const server: McpServerRow = {
                ...parseStatement(r, row, at),
                layer: r.optStr(row, 'layer', at) ?? '',
                editable: flag(row, 'editable'),
                used: flag(row, 'used'),
            }
            if (typeof row.sameNameAsUsed === 'boolean') server.sameNameAsUsed = row.sameNameAsUsed
            const state = SIGN_IN.find(known => known === row.signInState)
            if (state) server.signInState = state
            return server
        }),
    }
    const problem = r.optStr(o, 'projectProblem', 'result')
    if (problem !== undefined) out.projectProblem = problem
    return out
}

export function parseMcpTest(method: string, value: unknown): McpTestResult {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    const out: McpTestResult = {
        ok: flag(o, 'ok'),
        tools: (r.optArr(o, 'tools', 'result') ?? []).map((item, i) => {
            const at = `result.tools[${i}]`
            const t = r.obj(item, at)
            return { name: r.str(t, 'name', at), description: r.optStr(t, 'description', at) ?? '' }
        }),
        dropped: strings(r.optArr(o, 'dropped', 'result')),
    }
    const error = r.optStr(o, 'error', 'result')
    if (error !== undefined) out.error = error
    if (!out.ok && (o.needs === 'sign-in' || o.needs === 'key')) out.needs = o.needs
    if (!out.ok && o.cancelled === true) out.cancelled = true
    if (!out.ok && o.timedOut === true) out.timedOut = true
    return out
}

export function parseWebSearch(r: Reader, value: unknown): WebSearchStatus {
    const at = 'result.webSearch'
    const o = r.obj(value, at)
    const out: WebSearchStatus = {
        provider: r.str(o, 'provider', at),
        endpoint: r.optStr(o, 'endpoint', at) ?? '',
        layer: r.optStr(o, 'layer', at) ?? '',
        editable: flag(o, 'editable'),
    }
    if (isObj(o.key)) {
        out.key = { kind: r.str(o.key, 'kind', `${at}.key`) }
        const name = r.optStr(o.key, 'name', `${at}.key`)
        if (name !== undefined) out.key.name = name
        if (typeof o.key.resolves === 'boolean') out.key.resolves = o.key.resolves
    }
    return out
}

export function parseWebSearchTest(method: string, value: unknown): WebSearchTest {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    const out: WebSearchTest = { ok: flag(o, 'ok') }
    const results = r.optNum(o, 'results', 'result')
    if (results !== undefined) out.results = results
    const error = r.optStr(o, 'error', 'result')
    if (error !== undefined) out.error = error
    return out
}

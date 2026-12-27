import { parseStatement, parseWebSearch } from './mcp-parse'
import { isObj, Reader } from '../protocol/guards'
import {
    CHECK_CODES,
    KEY_SOURCES,
    PROVIDER_GROUPS,
    PROVIDER_KINDS,
    SETTING_LAYERS,
    type CloudField,
    type LocalRuntime,
    type ModelFacts,
    type ProviderPreset,
    type SetupCheck,
    type SetupChange,
    type SetupLocal,
    type SetupModels,
    type SetupPlan,
    type SetupProbe,
    type SetupSettings,
    type SetupStatus,
} from './setup-types'

export const strings = (values: unknown[] | undefined) =>
    (values ?? []).filter((v): v is string => typeof v === 'string')

export function parseStatus(method: string, value: unknown): SetupStatus {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    const out: SetupStatus = {
        configured: o.configured === true,
        keySource: r.oneOf(o, 'keySource', 'result', KEY_SOURCES),
        problems: strings(r.optArr(o, 'problems', 'result')),
    }
    for (const key of ['provider', 'model', 'endpointHost', 'baseUrl', 'keyName'] as const) {
        const v = r.optStr(o, key, 'result')
        if (v !== undefined) out[key] = v
    }
    if (o.webSearch !== undefined && o.webSearch !== null)
        out.webSearch = parseWebSearch(r, o.webSearch)
    return out
}

function parseCloudFields(r: Reader, p: Record<string, unknown>, at: string): CloudField[] {
    const cloud = r.obj(p.cloud, `${at}.cloud`)
    return r.arr(cloud, 'fields', `${at}.cloud`).map((item, i) => {
        const where = `${at}.cloud.fields[${i}]`
        const f = r.obj(item, where)
        const field: CloudField = {
            key: r.str(f, 'key', where),
            label: r.str(f, 'label', where),
            required: f.required === true,
        }
        const placeholder = r.optStr(f, 'placeholder', where)
        if (placeholder !== undefined) field.placeholder = placeholder
        return field
    })
}

export function parseProviders(method: string, value: unknown): ProviderPreset[] {
    const r = new Reader(method)
    return r.arr(r.obj(value, 'result'), 'providers', 'result').map((item, i) => {
        const at = `result.providers[${i}]`
        const p = r.obj(item, at)
        const out: ProviderPreset = {
            id: r.str(p, 'id', at),
            name: r.str(p, 'name', at),
            needsBaseUrl: p.needsBaseUrl === true,
        }
        const defaultModel = r.optStr(p, 'defaultModel', at)
        const keyEnvVar = r.optStr(p, 'keyEnvVar', at)
        const models = r.optArr(p, 'models', at)
        if (defaultModel !== undefined) out.defaultModel = defaultModel
        if (keyEnvVar !== undefined) out.keyEnvVar = keyEnvVar
        if (models) out.models = strings(models)
        if (p.group !== undefined) out.group = r.oneOf(p, 'group', at, PROVIDER_GROUPS)
        if (p.kind !== undefined) out.kind = r.oneOf(p, 'kind', at, PROVIDER_KINDS)
        const base = r.optStr(p, 'defaultBaseUrl', at)
        if (base !== undefined) out.defaultBaseUrl = base
        if (typeof p.keyOptional === 'boolean') out.keyOptional = p.keyOptional
        if (p.connection !== undefined) {
            const c = r.obj(p.connection, `${at}.connection`)
            out.connection = {
                active: c.active === true,
                keyStored: c.keyStored === true,
                envKey: c.envKey === true,
            }
        }
        if (p.cloud !== undefined) out.cloud = { fields: parseCloudFields(r, p, at) }
        return out
    })
}

export function parsePlan(method: string, value: unknown): SetupPlan {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    const plan: SetupPlan = {
        planId: r.str(o, 'planId', 'result'),
        file: r.optStr(o, 'file', 'result') ?? '',
        created: o.created === true,
        changes: r.arr(o, 'changes', 'result').map((item, i) => {
            const at = `result.changes[${i}]`
            const c = r.obj(item, at)
            const change: SetupChange = {
                path: r.str(c, 'path', at),
                after: c.after === null ? null : r.str(c, 'after', at),
            }
            const before = r.optStr(c, 'before', at)
            if (before !== undefined) change.before = before
            return change
        }),
    }
    if (Array.isArray(o.mcp))
        plan.mcp = o.mcp.map((item, i) => parseStatement(r, item, `result.mcp[${i}]`))
    if (Array.isArray(o.keysNoLongerUsed)) plan.keysNoLongerUsed = strings(o.keysNoLongerUsed)
    return plan
}

export function parseProbe(method: string, value: unknown): SetupProbe {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    const out: SetupProbe = { ok: o.ok === true, message: r.optStr(o, 'message', 'result') ?? '' }
    if (o.code !== undefined) out.code = r.oneOf(o, 'code', 'result', CHECK_CODES)
    return out
}

export function parseCheck(method: string, value: unknown): SetupCheck {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    return {
        ok: o.ok === true,
        code: r.oneOf(o, 'code', 'result', CHECK_CODES),
        message: r.optStr(o, 'message', 'result') ?? '',
    }
}

function parseFacts(r: Reader, item: unknown, at: string): ModelFacts {
    const m = r.obj(item, at)
    const out: ModelFacts = {
        id: r.str(m, 'id', at),
        source: r.oneOf(m, 'source', at, ['live', 'catalogue'] as const),
    }
    const context = r.optNum(m, 'contextWindow', at)
    const maxOutput = r.optNum(m, 'maxOutput', at)
    if (context !== undefined) out.contextWindow = context
    if (maxOutput !== undefined) out.maxOutput = maxOutput
    for (const key of ['images', 'tools', 'reasoning'] as const)
        if (typeof m[key] === 'boolean') out[key] = m[key]
    if (m.chat === false) out.chat = false
    if (m.price !== undefined && m.price !== null) {
        const p = r.obj(m.price, `${at}.price`)
        out.price = {
            input: r.num(p, 'input', `${at}.price`),
            output: r.num(p, 'output', `${at}.price`),
        }
        const cached = r.optNum(p, 'cachedInput', `${at}.price`)
        if (cached !== undefined) out.price.cachedInput = cached
    }
    return out
}

export function parseModels(method: string, value: unknown): SetupModels {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    const out: SetupModels = {
        models: r.arr(o, 'models', 'result').map((m, i) => parseFacts(r, m, `result.models[${i}]`)),
        live: o.live === true,
    }
    const fetchedAt = r.optStr(o, 'fetchedAt', 'result')
    const message = r.optStr(o, 'message', 'result')
    if (fetchedAt !== undefined) out.fetchedAt = fetchedAt
    if (message !== undefined) out.message = message
    return out
}

export function parseLocal(method: string, value: unknown): SetupLocal {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    const runtimes = r.arr(o, 'runtimes', 'result').map((item, i): LocalRuntime => {
        const at = `result.runtimes[${i}]`
        const x = r.obj(item, at)
        return {
            id: r.str(x, 'id', at),
            name: r.str(x, 'name', at),
            baseUrl: r.str(x, 'baseUrl', at),
            models: strings(r.optArr(x, 'models', at)),
        }
    })
    const out: SetupLocal = { runtimes }
    const checkedAt = r.optStr(o, 'checkedAt', 'result')
    if (checkedAt !== undefined) out.checkedAt = checkedAt
    return out
}

export function parseSettings(method: string, value: unknown): SetupSettings {
    const r = new Reader(method)
    const root = r.obj(value, 'result')
    const flag = (key: 'allowBypassInEditors' | 'memoryChoices') => {
        const o = root[key]
        if (!isObj(o)) return {}
        return {
            [key]: {
                value: o.value === true,
                layer: r.oneOf(o, 'layer', `result.${key}`, SETTING_LAYERS),
                editable: o.editable === true,
            },
        }
    }
    return {
        ...flag('allowBypassInEditors'),
        ...flag('memoryChoices'),
        values: r.arr(root, 'values', 'result').map((item, i) => {
            const at = `result.values[${i}]`
            const v = r.obj(item, at)
            return {
                path: r.str(v, 'path', at),
                value: v.value ?? null,
                layer: r.oneOf(v, 'layer', at, SETTING_LAYERS),
                editable: v.editable === true,
            }
        }),
    }
}

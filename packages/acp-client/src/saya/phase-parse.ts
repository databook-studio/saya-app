import { isObj, Reader, type Obj } from '../protocol/guards'
import {
    ESCALATION_WHEN,
    MODEL_ROLES,
    PHASE_REASONS,
    REVIEW_AUTO,
    type ModelProfile,
    type PhaseModels,
    type PhaseModelUpdate,
    type PhaseReason,
    type PhaseSlot,
    type ProfilesInfo,
    type RoleBinding,
    type SessionPhase,
    type SettingBinding,
} from './phase-types'

const SESSION_PHASES: readonly SessionPhase[] = ['plan', 'build']

function parseProfile(r: Reader, item: unknown, at: string): ModelProfile {
    const p = r.obj(item, at)
    const out: ModelProfile = {
        name: r.str(p, 'name', at),
        provider: r.str(p, 'provider', at),
        model: r.str(p, 'model', at),
        layer: r.str(p, 'layer', at),
        editable: p.editable === true,
        usable: p.usable === true,
    }
    for (const key of [
        'endpointHost',
        'baseUrl',
        'keyName',
        'keyEnvVar',
        'description',
        'problem',
    ] as const) {
        const v = r.optStr(p, key, at)
        if (v !== undefined) out[key] = v
    }
    return out
}

function parseBinding(r: Reader, value: unknown, at: string): RoleBinding {
    const b = r.obj(value, at)
    return {
        profile: r.str(b, 'profile', at),
        layer: r.optStr(b, 'layer', at) ?? '',
        editable: b.editable === true,
    }
}

export function parseProfiles(method: string, value: unknown): ProfilesInfo {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    const roles: ProfilesInfo['roles'] = {}
    const given = isObj(o.roles) ? o.roles : {}
    for (const role of MODEL_ROLES)
        if (given[role] !== undefined && given[role] !== null)
            roles[role] = parseBinding(r, given[role], `result.roles.${role}`)
    const out: ProfilesInfo = {
        profiles: r
            .arr(o, 'profiles', 'result')
            .map((p, i) => parseProfile(r, p, `result.profiles[${i}]`)),
        roles,
    }
    const fallback = parseFallback(given.fallback)
    if (fallback) out.fallback = fallback
    const auto = parseSetting(o.review, 'auto', REVIEW_AUTO)
    if (auto) out.reviewAuto = auto
    const when = parseSetting(o.escalation, 'when', ESCALATION_WHEN)
    if (when) out.escalateWhen = when
    return out
}

function parseFallback(value: unknown): ProfilesInfo['fallback'] {
    if (!isObj(value) || !Array.isArray(value.profiles)) return undefined
    return {
        profiles: value.profiles.filter((v): v is string => typeof v === 'string'),
        layer: typeof value.layer === 'string' ? value.layer : '',
        editable: value.editable === true,
    }
}

/** A setting this client knows the values of; one it does not is left out, never guessed. */
function parseSetting<K extends string, T extends string>(
    value: unknown,
    key: K,
    allowed: readonly T[]
): SettingBinding<T> | undefined {
    if (!isObj(value)) return undefined
    const v = value[key]
    if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) return undefined
    return {
        value: v as T,
        layer: typeof value.layer === 'string' ? value.layer : '',
        editable: value.editable === true,
    }
}

function parseSlot(r: Reader, value: unknown, at: string): PhaseSlot {
    const s = r.obj(value, at)
    return {
        profile: r.optStr(s, 'profile', at) ?? null,
        provider: r.str(s, 'provider', at),
        model: r.str(s, 'model', at),
        overridden: s.overridden === true,
    }
}

export function parsePhaseModels(method: string, value: unknown): PhaseModels {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    const out: PhaseModels = {
        active: r.oneOf(o, 'active', 'result', SESSION_PHASES),
        plan: parseSlot(r, o.plan, 'result.plan'),
        build: parseSlot(r, o.build, 'result.build'),
    }
    if (o.side !== undefined && o.side !== null) out.side = parseSlot(r, o.side, 'result.side')
    if (o.review !== undefined && o.review !== null)
        out.review = parseSlot(r, o.review, 'result.review')
    if (isObj(o.escalated)) {
        const e = o.escalated
        out.escalated = {
            profile: typeof e.profile === 'string' ? e.profile : null,
            provider: r.str(e, 'provider', 'result.escalated'),
            model: r.str(e, 'model', 'result.escalated'),
        }
    }
    return out
}

/** The phase block of a `session_info_update`, or undefined when absent or malformed: a display aid. */
export function parsePhaseModelUpdate(meta: unknown): PhaseModelUpdate | undefined {
    if (!isObj(meta) || !isObj(meta.saya) || !isObj(meta.saya.phaseModel)) return undefined
    const p: Obj = meta.saya.phaseModel
    const phase = p.phase
    if (phase !== 'plan' && phase !== 'build' && phase !== 'review') return undefined
    if (typeof p.provider !== 'string' || typeof p.model !== 'string') return undefined
    if (p.profile !== null && typeof p.profile !== 'string') return undefined
    const out: PhaseModelUpdate = {
        phase,
        profile: p.profile ?? null,
        provider: p.provider,
        model: p.model,
    }
    if (typeof p.problem === 'string') out.problem = p.problem
    if (typeof p.reason === 'string' && (PHASE_REASONS as readonly string[]).includes(p.reason))
        out.reason = p.reason as PhaseReason
    return out
}

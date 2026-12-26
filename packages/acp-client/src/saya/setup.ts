import type { RequestOptions } from '../connection'
import type { AgentCapabilities } from '../protocol/results'
import { Reader } from '../protocol/guards'
import type { ExtensionHost } from './extensions'
import {
    parseCheck,
    parseLocal,
    parseModels,
    parsePlan,
    parseProbe,
    parseProviders,
    parseSettings,
    parseStatus,
    strings,
} from './setup-parse'
import { parseProfiles } from './phase-parse'
import { UNTIMED } from './untimed'
import type { ProfilesInfo } from './phase-types'
import type {
    ProviderPreset,
    SetupCheck,
    SetupCheckRequest,
    SetupLocal,
    SetupModels,
    SetupModelsRequest,
    SetupApplied,
    SetupPlan,
    SetupPlanRequest,
    SetupProbe,
    SetupSettings,
    SetupStatus,
} from './setup-types'
import { hasMcpConfig } from './mcp'
import { parseWebSearchTest } from './mcp-parse'
import type { WebSearchTest } from './mcp-types'
import { checkSpendingChange } from './spending'

export type * from './setup-types'

/** The first version of the setup methods had no version number. */
const versionOf = (c: AgentCapabilities) => c.saya.setup?.version ?? 1
const has = (c: AgentCapabilities) => c.saya.setup !== undefined
const hasV2 = (c: AgentCapabilities) => has(c) && versionOf(c) >= 2
const hasWebSearch = (c: AgentCapabilities) => c.saya.setup?.webSearch !== undefined
const hasSpending = (c: AgentCapabilities) => c.saya.spending !== undefined
/** Review, fallback and escalation arrive with phase models version 2. */
export const hasReviewEscalate = (c: AgentCapabilities) => (c.saya.phaseModels?.version ?? 0) >= 2

/**
 * First-run setup: usable before any session exists. Only calls what the engine advertised,
 * and never carries a key: keys go to the host's own key storage, and a key is only named.
 */
export class SayaSetup {
    constructor(private readonly host: ExtensionHost) {}

    private async call(method: string, params: unknown, options: RequestOptions = {}) {
        this.host.require('_meta.saya.setup', has)
        return this.host.call(method, params, options)
    }

    private async callV2(method: string, params: unknown, options: RequestOptions = {}) {
        this.host.require('_meta.saya.setup.version>=2', hasV2)
        return this.host.call(method, params, options)
    }

    /** 1 for an engine that did not say. The v2 methods need 2. */
    get version(): number {
        const caps = this.host.capabilities()
        return caps ? versionOf(caps) : 1
    }

    /** Model profiles and per-phase roles are advertised on their own, not by the setup version. */
    get phaseModels(): boolean {
        return this.host.capabilities()?.saya.phaseModels !== undefined
    }

    /** The engine offers a review model, fallback models and escalation (phase models version 2). */
    get reviewEscalate(): boolean {
        const caps = this.host.capabilities()
        return caps !== undefined && hasReviewEscalate(caps)
    }

    /** Named model profiles and which of them each phase uses. */
    async profiles(signal?: AbortSignal): Promise<ProfilesInfo> {
        const method = '_saya/setup/profiles'
        this.host.require('_meta.saya.phaseModels', c => c.saya.phaseModels !== undefined)
        return parseProfiles(method, await this.host.call(method, {}, { signal }))
    }

    /** The search services a host may set up; absent when the engine offers none. */
    get webSearch() {
        return this.host.capabilities()?.saya.setup?.webSearch
    }

    /** Sends one fixed query to the planned or configured search service. */
    async testWebSearch(planId?: string, signal?: AbortSignal): Promise<WebSearchTest> {
        this.host.require('_meta.saya.setup.webSearch', hasWebSearch)
        const method = '_saya/websearch/test'
        const params = planId ? { planId } : {}
        const answer = await this.host.call(method, params, { signal, ...UNTIMED })
        return parseWebSearchTest(method, answer)
    }

    async status(signal?: AbortSignal): Promise<SetupStatus> {
        const method = '_saya/setup/status'
        return parseStatus(method, await this.call(method, {}, { signal }))
    }

    async providers(signal?: AbortSignal): Promise<ProviderPreset[]> {
        const method = '_saya/setup/providers'
        return parseProviders(method, await this.call(method, {}, { signal }))
    }

    /** What would be written; nothing is. */
    async plan(request: SetupPlanRequest, signal?: AbortSignal): Promise<SetupPlan> {
        const method = '_saya/setup/plan'
        const params: Record<string, unknown> = {}
        for (const key of ['provider', 'model', 'baseUrl', 'keyName', 'settings', 'cloud'] as const)
            if (request[key] !== undefined) params[key] = request[key]
        for (const key of ['profiles', 'roles'] as const) {
            if (request[key] === undefined) continue
            this.host.require('_meta.saya.phaseModels', c => c.saya.phaseModels !== undefined)
            params[key] = request[key]
        }
        const second = ['review', 'escalate', 'fallback'].some(
            k => request.roles && k in request.roles
        )
        if (second || request.review !== undefined || request.escalation !== undefined)
            this.host.require('_meta.saya.phaseModels.version>=2', hasReviewEscalate)
        for (const key of ['review', 'escalation'] as const)
            if (request[key] !== undefined) params[key] = request[key]
        if (request.mcp !== undefined) {
            this.host.require('_meta.saya.mcp.config', hasMcpConfig)
            params.mcp = request.mcp
        }
        if (request.webSearch !== undefined) {
            this.host.require('_meta.saya.setup.webSearch', hasWebSearch)
            params.webSearch = request.webSearch
        }
        if (request.spending !== undefined) {
            this.host.require('_meta.saya.spending', hasSpending)
            checkSpendingChange(request.spending)
            params.spending = request.spending
        }
        return parsePlan(method, await this.call(method, params, { signal }))
    }

    /** Writes exactly the planned change. The engine refuses a stale plan. */
    async apply(planId: string, signal?: AbortSignal): Promise<SetupApplied> {
        const method = '_saya/setup/apply'
        const r = new Reader(method)
        // The app may ask the person before passing this on, so it is not timed.
        const answer = await this.call(method, { planId }, { signal, ...UNTIMED })
        const o = r.obj(answer, 'result')
        const out: SetupApplied = { written: strings(r.optArr(o, 'written', 'result')) }
        for (const key of ['signInsForgotten', 'signInsLeft'] as const) {
            const names = strings(r.optArr(o, key, 'result'))
            if (names.length > 0) out[key] = names
        }
        return out
    }

    async probe(signal?: AbortSignal): Promise<SetupProbe> {
        const method = '_saya/setup/probe'
        return parseProbe(method, await this.call(method, {}, { signal, ...UNTIMED }))
    }

    /** v2: a provider's models, live when the engine could list them. */
    async models(request: SetupModelsRequest, signal?: AbortSignal): Promise<SetupModels> {
        const method = '_saya/setup/models'
        const params: Record<string, unknown> = { provider: request.provider }
        for (const key of ['baseUrl', 'keyName', 'refresh'] as const)
            if (request[key] !== undefined) params[key] = request[key]
        return parseModels(method, await this.callV2(method, params, { signal, ...UNTIMED }))
    }

    /** v2: the local runtimes the engine can reach, plus any extra hosts given. */
    async local(hosts?: string[], signal?: AbortSignal): Promise<SetupLocal> {
        const method = '_saya/setup/local'
        const params = hosts && hosts.length > 0 ? { hosts } : {}
        return parseLocal(method, await this.callV2(method, params, { signal }))
    }

    /** v2: tries a candidate provider and model before anything is written. */
    async check(request: SetupCheckRequest, signal?: AbortSignal): Promise<SetupCheck> {
        const method = '_saya/setup/check'
        const params: Record<string, unknown> = { provider: request.provider, model: request.model }
        for (const key of ['baseUrl', 'keyName', 'cloud'] as const)
            if (request[key] !== undefined) params[key] = request[key]
        return parseCheck(method, await this.callV2(method, params, { signal, ...UNTIMED }))
    }

    /** v2: the advanced settings and the layer that set each. */
    async settings(signal?: AbortSignal): Promise<SetupSettings> {
        const method = '_saya/setup/settings'
        return parseSettings(method, await this.callV2(method, {}, { signal }))
    }
}

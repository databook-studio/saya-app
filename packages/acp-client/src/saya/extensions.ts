import type { RequestOptions } from '../connection'
import type { AgentCapabilities } from '../protocol/results'
import {
    flag,
    parseGrantRemoval,
    parseGrants,
    parseJobOutput,
    parseJobStop,
    parseJobs,
    type GrantRemoval,
    type GrantsList,
    type JobOutput,
    type JobStop,
    type JobSummary,
} from './extensions-types'
import {
    FORK_METHOD,
    parseForkResult,
    parseRewindResult,
    REWIND_METHOD,
    type ForkResult,
    type RewindRequest,
    type RewindResult,
} from './rewind'
import { Reader } from '../protocol/guards'
import { parsePhaseModels } from './phase-parse'
import type { PhaseModels, PhaseRole } from './phase-types'
import { SayaSetup, hasReviewEscalate } from './setup'
import { SayaMcp } from './mcp'
import {
    INSTRUCTIONS_GET_METHOD,
    INSTRUCTIONS_SET_METHOD,
    parseInstructions,
    type Instructions,
} from './instructions'
import { parseSkillsList, SKILLS_LIST_METHOD, type SkillsList } from './skills'
import { SayaTeam } from './team-api'
import { parseCommands, type AvailableCommand } from '../protocol/updates'
import { parseMemoryItem, type MemoryItem } from './session-details'
import { parseSearchResult, SESSIONS_SEARCH_METHOD, type SearchResult } from './search'
import { parseSpending, SPENDING_GET_METHOD } from './spending'
import type { SpendingReport } from './spending-types'
import { UNTIMED } from './untimed'

/** What the extension calls need from the client: a request, and the capability gate. */
export interface ExtensionHost {
    call(method: string, params: unknown, options: RequestOptions): Promise<unknown>
    require(name: string, has: (caps: AgentCapabilities) => boolean): void
    /** What the engine advertised; none before `initialize`. */
    capabilities(): AgentCapabilities | undefined
}

/** Largest window the engine returns for one `_saya/jobs/output` read. */
export const JOB_PAGE_BYTES = 65536

/**
 * Saya's extension requests beyond session details: jobs, permission rules, MCP switches and
 * memory. Each is called only when the engine advertised it; none decides anything here.
 */
export class SayaExtensions {
    /** First-run setup: usable before any session exists. */
    readonly setup: SayaSetup
    /** The team surface (engine version 2). */
    readonly team: SayaTeam
    /** The configured MCP servers. */
    readonly mcp: SayaMcp

    constructor(private readonly host: ExtensionHost) {
        this.setup = new SayaSetup(host)
        this.team = new SayaTeam(host)
        this.mcp = new SayaMcp(host)
    }

    async jobsList(sessionId: string, signal?: AbortSignal): Promise<JobSummary[]> {
        this.host.require('_meta.saya.jobs', c => c.saya.jobs !== undefined)
        const method = '_saya/jobs/list'
        return parseJobs(method, await this.host.call(method, { sessionId }, { signal }))
    }

    async jobsOutput(
        jobId: string,
        args: { offset?: number; limit?: number; signal?: AbortSignal } = {}
    ): Promise<JobOutput> {
        this.host.require('_meta.saya.jobs', c => c.saya.jobs !== undefined)
        const method = '_saya/jobs/output'
        const params: Record<string, unknown> = { jobId }
        if (args.offset !== undefined) params.offset = args.offset
        if (args.limit !== undefined) params.limit = args.limit
        return parseJobOutput(method, await this.host.call(method, params, { signal: args.signal }))
    }

    async jobsStop(jobId: string, signal?: AbortSignal): Promise<JobStop> {
        this.host.require('_meta.saya.jobs', c => c.saya.jobs !== undefined)
        const method = '_saya/jobs/stop'
        return parseJobStop(method, await this.host.call(method, { jobId }, { signal }))
    }

    async grantsList(sessionId: string, signal?: AbortSignal): Promise<GrantsList> {
        this.host.require('_meta.saya.grants', c => c.saya.grants !== undefined)
        const method = '_saya/grants/list'
        return parseGrants(method, await this.host.call(method, { sessionId }, { signal }))
    }

    /** Only removes: a grant is never created or widened from a host. */
    async grantsRemove(sessionId: string, id: string, signal?: AbortSignal): Promise<GrantRemoval> {
        this.host.require('_meta.saya.grants', c => c.saya.grants !== undefined)
        const method = '_saya/grants/remove'
        return parseGrantRemoval(
            method,
            await this.host.call(method, { sessionId, id }, { signal })
        )
    }

    /** Per chat: it writes no configuration and touches no other session. */
    async mcpSetEnabled(
        sessionId: string,
        name: string,
        enabled: boolean,
        signal?: AbortSignal
    ): Promise<boolean> {
        this.host.require('_meta.saya.mcp', c => c.saya.mcp !== undefined)
        const method = '_saya/mcp/setEnabled'
        const result = await this.host.call(method, { sessionId, name, enabled }, { signal })
        return flag(method, result, 'enabled')
    }

    /** The skills the session loaded and what its loader skipped. Reads only. */
    async skillsList(sessionId: string, signal?: AbortSignal): Promise<SkillsList> {
        this.host.require('_meta.saya.skills', c => c.saya.skills !== undefined)
        const method = SKILLS_LIST_METHOD
        return parseSkillsList(await this.host.call(method, { sessionId }, { signal }))
    }

    /** The skills a session opened in `cwd` would load. No session is made. */
    async skillsIn(cwd: string, signal?: AbortSignal): Promise<SkillsList> {
        this.host.require('_meta.saya.skills.byFolder', c => c.saya.skills?.byFolder === true)
        return parseSkillsList(await this.host.call(SKILLS_LIST_METHOD, { cwd }, { signal }))
    }

    /** The commands a session opened in `cwd` would offer. No session is made. */
    async commandsIn(cwd: string, signal?: AbortSignal): Promise<AvailableCommand[]> {
        this.host.require('_meta.saya.commands.byFolder', c => c.saya.commands !== undefined)
        const method = '_saya/commands/list'
        const r = new Reader(method)
        const o = r.obj(await this.host.call(method, { cwd }, { signal }), 'result')
        return parseCommands(r, r.arr(o, 'availableCommands', 'result'), 'result')
    }

    /** Your instructions file and its digest. No session is needed. */
    async instructionsGet(signal?: AbortSignal): Promise<Instructions> {
        this.host.require('_meta.saya.instructions', c => c.saya.instructions !== undefined)
        const method = INSTRUCTIONS_GET_METHOD
        return parseInstructions(method, await this.host.call(method, {}, { signal }))
    }

    /** Replaces the file; refused when it no longer matches `expectedDigest`. Empty removes it. */
    async instructionsSet(
        text: string,
        expectedDigest: string,
        signal?: AbortSignal
    ): Promise<Instructions> {
        this.host.require('_meta.saya.instructions', c => c.saya.instructions !== undefined)
        const method = INSTRUCTIONS_SET_METHOD
        const params = { text, expectedDigest }
        return parseInstructions(method, await this.host.call(method, params, { signal }))
    }

    /** The saved chats of every folder holding `query`; a newer search stops an older one. */
    async searchSessions(query: string, signal?: AbortSignal): Promise<SearchResult> {
        this.host.require('_meta.saya.sessionSearch', c => c.saya.sessionSearch !== undefined)
        const call = this.host.call(SESSIONS_SEARCH_METHOD, { query }, { signal })
        return parseSearchResult(await call)
    }

    /** What was spent, against which limits; with a chat, that chat's too. Reads only. */
    async spending(sessionId?: string, signal?: AbortSignal): Promise<SpendingReport> {
        this.host.require('_meta.saya.spending', c => c.saya.spending !== undefined)
        const params = sessionId === undefined ? {} : { sessionId }
        return parseSpending(await this.host.call(SPENDING_GET_METHOD, params, { signal }))
    }

    /** Adds one line to `MEMORY.md`, for the folder unless `everywhere`. */
    async memoryAdd(
        sessionId: string,
        text: string,
        everywhere: boolean,
        signal?: AbortSignal
    ): Promise<{ added: boolean; item: MemoryItem }> {
        this.host.require('_meta.saya.memory.add', c => c.saya.memory?.add === true)
        const method = '_saya/memory/add'
        const params = { sessionId, text, ...(everywhere ? { everywhere: true } : {}) }
        const r = new Reader(method)
        const o = r.obj(await this.host.call(method, params, { signal }), 'result')
        return { added: o.added === true, item: parseMemoryItem(r, o.item, 'result.item') }
    }

    /** Withdraws one remembered line of either scope. False when there was none. */
    async memoryForget(sessionId: string, id: string, signal?: AbortSignal): Promise<boolean> {
        this.host.require('_meta.saya.sessionDetails', c => c.saya.sessionDetails !== undefined)
        const method = '_saya/memory/forget'
        const result = await this.host.call(method, { sessionId, id }, { signal })
        return flag(method, result, 'forgotten')
    }

    /** The model each phase uses in this chat. */
    async phaseModels(sessionId: string, signal?: AbortSignal): Promise<PhaseModels> {
        this.host.require('_meta.saya.phaseModels', c => c.saya.phaseModels !== undefined)
        const method = '_saya/session/phaseModels'
        return parsePhaseModels(method, await this.host.call(method, { sessionId }, { signal }))
    }

    /** A per-chat override of one phase (`null`: the configured role again). Never written to config. */
    async setPhaseModel(
        sessionId: string,
        phase: PhaseRole,
        profile: string | null,
        signal?: AbortSignal
    ): Promise<PhaseModels> {
        this.host.require('_meta.saya.phaseModels', c => c.saya.phaseModels !== undefined)
        const method = '_saya/session/setPhaseModel'
        const params = { sessionId, phase, profile }
        return parsePhaseModels(method, await this.host.call(method, params, { signal }))
    }

    /**
     * Starts a review turn on the review model (read-only, as `/review`). Answers when the turn
     * ends. The engine refuses with its own sentence outside a git workspace, or while busy.
     */
    async review(sessionId: string, signal?: AbortSignal): Promise<{ stopReason?: string }> {
        this.host.require('_meta.saya.phaseModels.version>=2', hasReviewEscalate)
        const method = '_saya/session/review'
        const r = new Reader(method)
        const o = r.obj(
            await this.host.call(method, { sessionId }, { signal, ...UNTIMED }),
            'result'
        )
        const stopReason = r.optStr(o, 'stopReason', 'result')
        return stopReason === undefined ? {} : { stopReason }
    }

    /** Moves this chat to the stronger model now (as `/escalate`). */
    async escalate(sessionId: string, signal?: AbortSignal): Promise<void> {
        this.host.require('_meta.saya.phaseModels.version>=2', hasReviewEscalate)
        await this.host.call('_saya/session/escalate', { sessionId }, { signal })
    }

    /** A new session holding the conversation up to and including a message (all without one). */
    async forkSession(
        sessionId: string,
        messageId?: string,
        signal?: AbortSignal
    ): Promise<ForkResult> {
        this.host.require('_meta.saya.forkSession', c => c.saya.forkSession !== undefined)
        const params = messageId === undefined ? { sessionId } : { sessionId, messageId }
        return parseForkResult(await this.host.call(FORK_METHOD, params, { signal }))
    }

    /** Puts a session back to the end of a message; a scope the engine did not advertise is refused. */
    async rewind(request: RewindRequest, signal?: AbortSignal): Promise<RewindResult> {
        const { sessionId, messageId, scope, dryRun } = request
        this.host.require(
            `_meta.saya.rewind.${scope}`,
            c => c.saya.rewind?.scopes.includes(scope) === true
        )
        const params = { sessionId, messageId, scope, dryRun }
        return parseRewindResult(
            await this.host.call(REWIND_METHOD, params, { signal, ...UNTIMED })
        )
    }
}

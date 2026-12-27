import { isObj, Reader } from '../protocol/guards'
import { parseDocumentLimits, type DocumentLimits } from './documents'
import { parseSpendingOffer } from './spending'

export type InsertTarget = 'cursor' | 'newCell'

/** What the engine says it supports under `agentCapabilities._meta.saya`. */
export interface SayaAgentCapabilities {
    /** The longest request line the engine reads, in bytes. Absent: 1 MiB. */
    maxRequestBytes?: number
    contextAttach?: { maxItems: number; maxItemBytes: number; maxTotalBytes: number }
    /** Documents as attachments: the engine reads their text. */
    documents?: DocumentLimits
    insertText?: { targets: string[]; maxBytes: number }
    sessionDetails?: { maxInstructionFiles: number; maxSkills: number; maxDescriptionChars: number }
    askUser?: { maxQuestionChars: number; maxOptions: number }
    /** The engine has the reminder tool. */
    reminders?: { version: number }
    /** `_saya/sessions/search` over saved chats, with its bounds. */
    sessionSearch?: { minQueryChars: number; maxQueryChars: number; maxHits: number }
    /** `_saya/memory/add` and `forget`, and the scopes a line can have. */
    memory?: { add: boolean; forget: boolean; scopes: string[] }
    /** `_saya/instructions/get` and `set`. */
    instructions?: { maxBytes: number }
    /** `_saya/skills/list`. */
    skills?: { maxSkills: number; byFolder?: true }
    /** `_saya/commands/list` by folder. */
    commands?: { byFolder: true }
    forkSession?: { messageIds: string }
    /** `beforeFirst` names the state before the first message, when the engine takes it. */
    rewind?: { scopes: string[]; beforeFirst?: string }
    childSessions?: { maxChildren: number }
    jobs?: { maxOutputBytes: number; maxJobs: number; maxCommandChars: number }
    grants?: { maxGrants: number }
    mcp?: {
        maxServers: number
        maxErrorChars: number
        /** A host may add, change, test and remove servers. */
        config?: { maxConfigured: number; testSeconds: number; cancelTest?: true }
        /** A host may sign in to a saved server; one sign-in ends by itself after `seconds`. */
        signIn?: { seconds: number }
    }
    /** Whether the user opted in to a bypass mode in chats (`allowBypassInEditors`). */
    bypass?: { allowed: boolean }
    /** First-run setup methods, usable before a session. `version` is 1 when the engine sent none. */
    setup?: { version: number; webSearch?: { providers: ('searxng' | 'brave')[]; test: boolean } }
    /** What model calls cost, the person's limits and prices. In US dollars. */
    spending?: { nearPercent: number; maxPrices: number }
    /** Model profiles, per-phase roles and per-chat overrides. */
    phaseModels?: { version: number }
    /** Background workers (1) and the team surface: list, messages, send, control (2). */
    team?: {
        version: number
        maxBackground: number
        maxMessages?: number
        maxMessageBytes?: number
    }
}

/** What this client declares under `clientCapabilities._meta.saya`. Only a literal true counts. */
export interface SayaClientCapabilities {
    insertText?: true
    askUser?: true
    reminders?: true
    generateTitles?: true
    /** The host shows `_saya/spending/notice`. */
    spending?: true
}

/**
 * Reads the SAYA block of the agent capabilities. Extensions this package does not know
 * (the engine's database ones among them) are ignored, never surfaced.
 */
export function parseSayaCapabilities(meta: unknown): SayaAgentCapabilities {
    if (!isObj(meta) || !isObj(meta.saya)) return {}
    const r = new Reader('initialize')
    const at = 'result.agentCapabilities._meta.saya'
    const saya = meta.saya
    const out: SayaAgentCapabilities = {}
    const max = saya.maxRequestBytes
    if (typeof max === 'number' && Number.isSafeInteger(max) && max > 0) out.maxRequestBytes = max
    if (isObj(saya.contextAttach)) {
        const c = saya.contextAttach
        out.contextAttach = {
            maxItems: r.num(c, 'maxItems', `${at}.contextAttach`),
            maxItemBytes: r.num(c, 'maxItemBytes', `${at}.contextAttach`),
            maxTotalBytes: r.num(c, 'maxTotalBytes', `${at}.contextAttach`),
        }
    }
    const documents = parseDocumentLimits(saya.documents)
    if (documents) out.documents = documents
    if (isObj(saya.insertText)) {
        const t = saya.insertText
        out.insertText = {
            targets: r
                .arr(t, 'targets', `${at}.insertText`)
                .filter((v): v is string => typeof v === 'string'),
            maxBytes: r.num(t, 'maxBytes', `${at}.insertText`),
        }
    }
    if (isObj(saya.sessionDetails)) {
        const d = saya.sessionDetails
        const where = `${at}.sessionDetails`
        out.sessionDetails = {
            maxInstructionFiles: r.num(d, 'maxInstructionFiles', where),
            maxSkills: r.num(d, 'maxSkills', where),
            maxDescriptionChars: r.num(d, 'maxDescriptionChars', where),
        }
    }
    if (isObj(saya.askUser)) {
        const a = saya.askUser
        out.askUser = {
            maxQuestionChars: r.num(a, 'maxQuestionChars', `${at}.askUser`),
            maxOptions: r.num(a, 'maxOptions', `${at}.askUser`),
        }
    }
    if (isObj(saya.reminders)) {
        out.reminders = { version: r.num(saya.reminders, 'version', `${at}.reminders`) }
    }
    if (isObj(saya.sessionSearch)) {
        const q = saya.sessionSearch
        const where = `${at}.sessionSearch`
        out.sessionSearch = {
            minQueryChars: r.num(q, 'minQueryChars', where),
            maxQueryChars: r.num(q, 'maxQueryChars', where),
            maxHits: r.num(q, 'maxHits', where),
        }
    }
    if (isObj(saya.memory)) {
        const m = saya.memory
        out.memory = {
            add: m.add === true,
            forget: m.forget === true,
            scopes: r
                .arr(m, 'scopes', `${at}.memory`)
                .filter((v): v is string => typeof v === 'string'),
        }
    }
    if (isObj(saya.instructions)) {
        const i = saya.instructions
        out.instructions = { maxBytes: r.num(i, 'maxBytes', `${at}.instructions`) }
    }
    if (isObj(saya.commands) && saya.commands.byFolder === true) {
        out.commands = { byFolder: true }
    }
    if (isObj(saya.skills)) {
        out.skills = { maxSkills: r.num(saya.skills, 'maxSkills', `${at}.skills`) }
        if (saya.skills.byFolder === true) out.skills.byFolder = true
    }
    if (isObj(saya.childSessions)) {
        out.childSessions = {
            maxChildren: r.num(saya.childSessions, 'maxChildren', `${at}.childSessions`),
        }
    }
    if (isObj(saya.jobs)) {
        const j = saya.jobs
        const where = `${at}.jobs`
        out.jobs = {
            maxOutputBytes: r.num(j, 'maxOutputBytes', where),
            maxJobs: r.num(j, 'maxJobs', where),
            maxCommandChars: r.num(j, 'maxCommandChars', where),
        }
    }
    if (isObj(saya.grants)) {
        out.grants = { maxGrants: r.num(saya.grants, 'maxGrants', `${at}.grants`) }
    }
    if (isObj(saya.mcp)) {
        const m = saya.mcp
        out.mcp = {
            maxServers: r.num(m, 'maxServers', `${at}.mcp`),
            maxErrorChars: r.num(m, 'maxErrorChars', `${at}.mcp`),
        }
        if (isObj(m.config) && m.config.version === 1)
            out.mcp.config = {
                maxConfigured: r.num(m.config, 'maxConfigured', `${at}.mcp.config`),
                testSeconds: r.num(m.config, 'testSeconds', `${at}.mcp.config`),
                ...(m.config.cancelTest === true ? { cancelTest: true as const } : {}),
            }
        if (isObj(m.signIn) && m.signIn.version === 1)
            out.mcp.signIn = { seconds: r.num(m.signIn, 'seconds', `${at}.mcp.signIn`) }
    }
    if (isObj(saya.bypass)) out.bypass = { allowed: saya.bypass.allowed === true }
    if (isObj(saya.setup)) {
        const version = saya.setup.version
        out.setup = { version: typeof version === 'number' && version >= 1 ? version : 1 }
        const search = saya.setup.webSearch
        if (isObj(search) && Array.isArray(search.providers))
            out.setup.webSearch = {
                providers: search.providers.filter(
                    (p): p is 'searxng' | 'brave' => p === 'searxng' || p === 'brave'
                ),
                test: search.test === true,
            }
    }
    const spending = parseSpendingOffer(saya.spending)
    if (spending) out.spending = spending
    if (isObj(saya.phaseModels)) {
        const version = saya.phaseModels.version
        out.phaseModels = { version: typeof version === 'number' && version >= 1 ? version : 1 }
    }
    if (isObj(saya.team)) out.team = parseTeamCapability(saya.team)
    if (isObj(saya.forkSession)) {
        out.forkSession = { messageIds: r.str(saya.forkSession, 'messageIds', `${at}.forkSession`) }
    }
    if (isObj(saya.rewind)) {
        out.rewind = {
            scopes: r
                .arr(saya.rewind, 'scopes', `${at}.rewind`)
                .filter((v): v is string => typeof v === 'string'),
        }
        const first = saya.rewind.beforeFirst
        if (typeof first === 'string') out.rewind.beforeFirst = first
    }
    return out
}

function parseTeamCapability(
    t: Record<string, unknown>
): NonNullable<SayaAgentCapabilities['team']> {
    const num = (v: unknown): number | undefined =>
        typeof v === 'number' && Number.isFinite(v) ? v : undefined
    const team: NonNullable<SayaAgentCapabilities['team']> = {
        version: typeof t.version === 'number' && t.version >= 1 ? t.version : 1,
        maxBackground: num(t.maxBackground) ?? 0,
    }
    const messages = num(t.maxMessages)
    const bytes = num(t.maxMessageBytes)
    if (messages !== undefined) team.maxMessages = messages
    if (bytes !== undefined) team.maxMessageBytes = bytes
    return team
}

import type { MemoryEnd } from '@saya/acp-client'
import { COMMANDS, MODELS, MODES, PAST, REPORT, configOptions } from './script-data'
import {
    COMPACTED_USED,
    detailsFor,
    INIT,
    type Frame,
    type Params,
    type Turn,
    usage,
    USAGE,
} from './script-details'
import { editTurn } from './script-edit'
import { History } from './script-history'
import { Jobs } from './script-jobs'
import { replayChat } from './script-replay'
import {
    helperTurn,
    jobTurn,
    planTurn,
    questionTurn,
    type Child,
    type Ended,
    type World,
} from './script-turns'
import type { ScriptOptions } from './script-options'
import { BypassScript } from './script-bypass'
import { PagesScript } from './script-pages'
import { PickerScript } from './script-picker'
import { PhaseScript, withPhaseModels } from './script-phases'
import { ReviewScript } from './script-review'
import { SetupScript } from './script-setup'
import { ToolsScript, withTools } from './script-tools'
import { TeamScript, withTeam } from './script-team'
import { finishTurn } from './script-finish'
import { Wire } from './script-wire'

export type { ScriptOptions }

/**
 * A scripted stand-in for `saya acp` on the agent end of an in-memory transport: streaming
 * text, a read, an edit that needs approval, a plan, usage, and short demos of a question,
 * plan approval, a helper, a background job, fork and rewind. It makes no decisions of its own
 * beyond following the script and honouring the user's answers.
 */
export class ScriptedAgent {
    readonly wire: Wire
    private opened = 0
    private readonly modes = new Map<string, string>()
    private readonly models = new Map<string, string>()
    readonly turns = new Map<string, Turn>()
    private readonly used = new Map<string, number>()
    readonly history = new History()
    private readonly jobs = new Jobs()
    private readonly pages = new PagesScript()
    private readonly setup: SetupScript
    private readonly tools: ToolsScript | undefined
    private readonly phases: PhaseScript | undefined
    private readonly reviews: ReviewScript | undefined
    private readonly team: TeamScript | undefined
    private readonly picker: PickerScript | undefined
    private readonly bypass: BypassScript | undefined
    private readonly capabilities: unknown
    /** The model a chat opens with: the one the setup status names in the new-chat demo. */
    private readonly firstModel: string
    private readonly children = new Map<string, Child>()
    private readonly world: World = {
        jobs: this.jobs,
        children: this.children,
        setMode: (sessionId, mode) => void this.modes.set(sessionId, mode),
        switchPhase: (sessionId, phase) => this.switchPhase(sessionId, phase),
    }

    constructor(end: MemoryEnd, options: ScriptOptions = {}) {
        this.wire = new Wire(end, options.delayMs ?? 40)
        this.firstModel = options.newChat ? 'claude-x' : MODELS[0]!.value
        this.setup = new SetupScript(options.keys ?? new Set(), options)
        this.phases =
            options.phaseModels || options.newChat
                ? new PhaseScript(id => this.models.get(id) ?? this.firstModel)
                : undefined
        this.reviews =
            this.phases && options.reviewEscalate
                ? new ReviewScript(this.phases, this.wire, this.turns, options.slowReviewMs)
                : undefined
        const base = this.phases ? withPhaseModels(INIT, this.reviews ? 2 : 1) : INIT
        this.picker = options.picker || options.newChat ? new PickerScript() : undefined
        this.team = options.team
            ? new TeamScript(this.wire, options.team, this.children)
            : undefined
        this.capabilities = this.team ? withTeam(base as typeof INIT, options.team!) : base
        this.bypass = options.bypass ? new BypassScript() : undefined
        this.tools = options.tools ? new ToolsScript() : undefined
        if (this.tools) this.capabilities = withTools(this.capabilities as typeof INIT)
        end.onLine(line => void this.onLine(line))
    }

    private async onLine(line: string): Promise<void> {
        const frame = JSON.parse(line) as Frame
        const params = (frame.params ?? {}) as Params
        if (frame.method === undefined) return this.wire.answered(frame.id as number, frame.result)
        if (frame.method === 'session/cancel') return this.cancel(params.sessionId as string)
        try {
            const result = await this.handle(frame.method as string, params)
            if (frame.id !== undefined && result !== undefined)
                this.wire.send({ id: frame.id, result })
        } catch (error) {
            // A refusal the script throws as `{ code, message }` is answered as an error.
            const { code, message } = error as { code?: number; message?: string }
            if (frame.id !== undefined)
                this.wire.send({
                    id: frame.id,
                    error: { code: code ?? -32603, message: message ?? '' },
                })
        }
    }

    private switchPhase(sessionId: string, phase: 'plan' | 'build'): void {
        if (!this.phases) return
        this.wire.update(sessionId, {
            sessionUpdate: 'session_info_update',
            _meta: { saya: { phaseModel: this.phases.switch(sessionId, phase) } },
        })
    }

    private cancel(sessionId: string): void {
        const turn = this.turns.get(sessionId)
        if (!turn) return
        turn.cancelled = true
        turn.wake()
    }

    private async handle(method: string, params: Params): Promise<unknown> {
        const sessionId = params.sessionId as string
        switch (method) {
            case 'initialize':
                return (
                    this.bypass?.capabilities(this.capabilities as typeof INIT) ?? this.capabilities
                )
            case 'session/new':
                return this.open(`session-${++this.opened}`)
            case 'session/load': {
                const result = this.open(sessionId)
                replayChat(this.wire, this.history, this.children, sessionId)
                return result
            }
            case 'session/list':
                return {
                    sessions: PAST.map(p => ({
                        sessionId: p.sessionId,
                        cwd: p.cwd,
                        title: p.title,
                        updatedAt: p.updatedAt,
                    })),
                }
            case 'session/close':
                return {}
            case 'session/set_mode':
                this.bypass?.check(params.modeId as string)
                this.modes.set(sessionId, params.modeId as string)
                return {}
            case 'session/set_config_option': {
                const { configId, value } = params as { configId: string; value: string }
                if (!this.picker?.set(sessionId, configId, value)) this.models.set(sessionId, value)
                return { configOptions: this.options(sessionId) }
            }
            case 'session/prompt':
                return this.prompt(sessionId, params)
            case '_saya/sessionDetails':
                return detailsFor(this.used.get(sessionId) ?? USAGE.used, this.pages.memory())
            default:
                return this.extension(method, params)
        }
    }

    /** The SAYA extension requests: fork, rewind and jobs. */
    private extension(method: string, params: Params): unknown {
        const sessionId = params.sessionId as string
        switch (method) {
            case '_saya/forkSession': {
                const id = this.history.fork(sessionId, params.messageId as string | undefined)
                this.open(id)
                return { sessionId: id, configOptions: this.options(id) }
            }
            case '_saya/rewind':
                return this.history.rewind(
                    sessionId,
                    params.messageId as string,
                    params.scope as string,
                    params.dryRun === true
                )
            case '_saya/jobs/list':
                return { jobs: this.jobs.list(sessionId) }
            case '_saya/jobs/output':
                return this.jobs.output(params.jobId as string) ?? {}
            case '_saya/jobs/stop': {
                const job = this.jobs.stop(params.jobId as string)
                return {
                    status: job?.status ?? 'exited',
                    ...(job?.exitCode === undefined ? {} : { exitCode: job.exitCode }),
                }
            }
            case '_saya/session/review':
                return this.reviews ? this.reviews.review(sessionId) : {}
            default: {
                const own = this.reviews ?? this.phases
                if (method === '_saya/setup/status' && this.tools)
                    return {
                        ...(this.setup.handle(method, params) as object),
                        ...this.tools.status(),
                    }
                return (
                    this.tools?.handle(method, params) ??
                    this.team?.handle(method, params) ??
                    this.bypass?.handle(method, params) ??
                    own?.handle(method, params) ??
                    this.pages.handle(method, params) ??
                    this.setup.handle(method, params) ??
                    {}
                )
            }
        }
    }

    private options(sessionId: string) {
        const mode = this.modes.get(sessionId) ?? 'ask'
        const model = this.models.get(sessionId) ?? this.firstModel
        return this.picker?.options(sessionId, mode, model) ?? configOptions(mode, model)
    }

    private open(id: string) {
        const child = this.children.get(id)
        this.modes.set(id, child ? 'read-only' : 'ask')
        this.models.set(id, this.firstModel)
        setTimeout(
            () =>
                this.wire.update(id, {
                    sessionUpdate: 'available_commands_update',
                    availableCommands: COMMANDS,
                }),
            0
        )
        return {
            sessionId: id,
            modes: {
                currentModeId: this.modes.get(id),
                availableModes: this.bypass?.modes() ?? MODES,
            },
            configOptions: this.options(id),
            ...(child
                ? { _meta: { saya: { parentSessionId: child.parent, readOnly: true } } }
                : {}),
        }
    }

    private finish(sessionId: string, asked: string, ended: Ended): unknown {
        return finishTurn(this, sessionId, asked, ended)
    }

    private async prompt(sessionId: string, params: Params): Promise<unknown> {
        // As the engine: one turn at a time on a session.
        if (this.turns.has(sessionId))
            throw { code: -32001, message: 'a prompt is already running on this session' }
        const turn: Turn = { cancelled: false, wake: () => undefined }
        this.turns.set(sessionId, turn)
        const { wire } = this
        const cancelled = () => {
            this.turns.delete(sessionId)
            return { stopReason: 'cancelled' }
        }
        const asked = (params.prompt as { text?: string }[]).map(b => b.text ?? '').join(' ')
        const lower = asked.toLowerCase()
        const simple = async (text: string, used?: number) => {
            if (used !== undefined) {
                this.used.set(sessionId, used)
                wire.update(sessionId, usage(used))
            }
            await wire.stream(sessionId, text, turn)
            return turn.cancelled ? cancelled() : this.finish(sessionId, asked, { text })
        }
        const scenario = async (run: Promise<Ended>) => {
            const ended = await run
            return turn.cancelled ? cancelled() : this.finish(sessionId, asked, ended)
        }
        if (lower.trim() === '/compact')
            return simple('Older turns are summarised.', COMPACTED_USED)
        if (lower.includes('/help'))
            return simple('Commands: /help, /model, /mode, /compact, /usage.')
        if (lower.includes('weekly report')) return simple(REPORT)
        if (lower.includes('ask me') || lower.includes('a question'))
            return scenario(questionTurn(wire, sessionId, turn))
        if (this.reviews && lower.includes('keeps failing'))
            return scenario(this.reviews.stuckTurn(sessionId, turn))
        if (lower.includes('draft a plan'))
            return scenario(planTurn(wire, this.world, sessionId, turn))
        if (this.team && lower.includes('team')) return scenario(this.team.turn(sessionId, turn))
        if (lower.includes('helper')) return scenario(helperTurn(wire, this.world, sessionId, turn))
        if (lower.includes('job')) return scenario(jobTurn(wire, this.world, sessionId, turn))
        const ended = await editTurn(wire, sessionId, turn, {
            research: lower.includes('research'),
            nth: this.history.turns(sessionId).length + 1,
        })
        if (ended.cancelled) return cancelled()
        if (ended.used !== undefined) this.used.set(sessionId, ended.used)
        return this.finish(sessionId, asked, ended)
    }
}

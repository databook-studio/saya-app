import type { Params, Turn } from './script-details'
import type { PhaseScript } from './script-phases'
import type { Ended } from './script-turns'
import type { Wire } from './script-wire'

const refuse = (message: string): never => {
    throw { code: -32002, message }
}

type Role = 'review' | 'escalate'
interface Row {
    path: string
    before?: string
    after: string | null
}
const REVIEW_TEXT =
    'Reviewed the changes. The launch summary reads well. One thing to check: the date in the second paragraph still says February.'

/**
 * What a version 2 engine adds to the phase script: a review model, a fallback list, a stronger
 * model for when a task is stuck, the two settings, and short turns that show each. It decorates
 * the version 1 script rather than changing it, and makes no model call.
 */
export class ReviewScript {
    private roles = new Map<Role, string>([
        ['review', 'fast'],
        ['escalate', 'planner'],
    ])
    private fallback = ['fast']
    private auto = 'off'
    private when = 'ask'
    private readonly escalated = new Map<string, string>()
    private readonly pending = new Map<string, () => void>()

    /** `turns`: the engine's turns in flight, so a cancel reaches a review. */
    constructor(
        private readonly base: PhaseScript,
        private readonly wire: Wire,
        private readonly turns: Map<string, Turn>,
        /** A review that runs this long (ms) reading files first, as a real one does. */
        private readonly slowMs = 0
    ) {}

    handle(method: string, params: Params): unknown {
        const id = params.sessionId as string
        switch (method) {
            case '_saya/setup/profiles':
                return this.profiles(this.base.handle(method, params))
            case '_saya/session/phaseModels':
                return this.phases(this.base.handle(method, params), id)
            case '_saya/setup/plan':
                return this.plan(params)
            case '_saya/setup/apply': {
                const planId = params.planId as string
                this.pending.get(planId)?.()
                this.pending.delete(planId)
                return this.base.handle(method, params)
            }
            case '_saya/session/escalate':
                return this.escalate(id)
            default:
                return this.base.handle(method, params)
        }
    }

    private binding = (role: Role) => {
        const profile = this.roles.get(role)
        return profile ? { [role]: { profile, layer: 'user', editable: true } } : {}
    }

    private profiles(base: unknown) {
        const info = base as { roles: Record<string, unknown> }
        return {
            ...info,
            roles: {
                ...info.roles,
                ...this.binding('review'),
                ...this.binding('escalate'),
                ...(this.fallback.length > 0
                    ? { fallback: { profiles: this.fallback, layer: 'user', editable: true } }
                    : {}),
            },
            review: { auto: this.auto, layer: 'user', editable: true },
            escalation: { when: this.when, layer: 'user', editable: true },
        }
    }

    private slot(name: string | undefined) {
        const p = name ? this.base.profile(name) : undefined
        return p
            ? { profile: p.name, provider: p.provider, model: p.model, overridden: false }
            : undefined
    }

    private phases(base: unknown, sessionId: string) {
        const review = this.slot(this.roles.get('review'))
        const name = this.escalated.get(sessionId)
        const p = name ? this.base.profile(name) : undefined
        return {
            ...(base as object),
            ...(review ? { review } : {}),
            ...(p ? { escalated: { profile: p.name, provider: p.provider, model: p.model } } : {}),
        }
    }

    private plan(params: Params) {
        const roles = { ...((params.roles ?? {}) as Record<string, unknown>) }
        const own = { review: roles.review, escalate: roles.escalate, fallback: roles.fallback }
        delete roles.review
        delete roles.escalate
        delete roles.fallback
        const base = this.base.handle('_saya/setup/plan', { ...params, roles }) as {
            planId: string
            changes: Row[]
        }
        const rows: Row[] = (['review', 'escalate'] as const)
            .filter(role => own[role] !== undefined)
            .map(role => ({
                path: `ai.roles.${role}`,
                ...(this.roles.has(role) ? { before: this.roles.get(role) } : {}),
                after: (own[role] as string | null) ?? null,
            }))
        if (own.fallback !== undefined)
            rows.push({
                path: 'ai.roles.fallback',
                ...(this.fallback.length > 0 ? { before: this.fallback.join(', ') } : {}),
                after: Array.isArray(own.fallback) ? own.fallback.join(', ') : null,
            })
        const review = params.review as { auto?: string } | undefined
        const escalation = params.escalation as { when?: string } | undefined
        if (review?.auto)
            rows.push({ path: 'ai.review.auto', before: this.auto, after: review.auto })
        if (escalation?.when)
            rows.push({
                path: 'ai.escalation.when',
                before: this.when,
                after: escalation.when,
            } as never)
        this.pending.set(base.planId, () => {
            for (const role of ['review', 'escalate'] as const) {
                if (own[role] === undefined) continue
                if (own[role] === null) this.roles.delete(role)
                else this.roles.set(role, own[role] as string)
            }
            if (own.fallback !== undefined)
                this.fallback = Array.isArray(own.fallback) ? (own.fallback as string[]) : []
            if (review?.auto) this.auto = review.auto
            if (escalation?.when) this.when = escalation.when
        })
        return { ...base, changes: [...base.changes, ...rows] }
    }

    private announce(sessionId: string, phase: string, reason: string, name: string) {
        const p = this.base.profile(name)
        if (!p) return
        this.wire.update(sessionId, {
            sessionUpdate: 'session_info_update',
            _meta: {
                saya: {
                    phaseModel: {
                        phase,
                        reason,
                        profile: p.name,
                        provider: p.provider,
                        model: p.model,
                    },
                },
            },
        })
    }

    private escalate(sessionId: string): unknown {
        const name = this.roles.get('escalate')
        if (!name) return refuse('No stronger model is set up.')
        this.base.handle('_saya/session/setPhaseModel', {
            sessionId,
            phase: 'build',
            profile: name,
        })
        this.escalated.set(sessionId, name)
        this.announce(sessionId, 'build', 'escalate', name)
        return this.slot(name)
    }

    /** A review turn on the review model: says who reviews, streams the review, ends. */
    async review(sessionId: string): Promise<unknown> {
        const turn: Turn = { cancelled: false, wake: () => undefined }
        this.turns.set(sessionId, turn)
        try {
            const name = this.roles.get('review')
            if (name) this.announce(sessionId, 'review', 'review', name)
            await this.read(sessionId, turn)
            await this.wire.stream(sessionId, REVIEW_TEXT, turn)
            return { stopReason: turn.cancelled ? 'cancelled' : 'end_turn' }
        } finally {
            this.turns.delete(sessionId)
        }
    }

    /** Tool calls spread over `slowMs`; a cancel ends the wait at once. */
    private async read(sessionId: string, turn: Turn): Promise<void> {
        if (this.slowMs <= 0) return
        const steps = 6
        for (let n = 1; n <= steps && !turn.cancelled; n++) {
            const toolCallId = `rv${n}`
            const call = { toolCallId, title: `Read file ${n}`, kind: 'read' }
            this.wire.update(sessionId, {
                sessionUpdate: 'tool_call',
                ...call,
                status: 'in_progress',
            })
            await new Promise(resolve => {
                const timer = setTimeout(resolve, this.slowMs / steps)
                turn.wake = () => {
                    clearTimeout(timer)
                    resolve(undefined)
                }
            })
            this.wire.update(sessionId, {
                sessionUpdate: 'tool_call_update',
                toolCallId,
                status: 'completed',
            })
        }
    }

    /**
     * A turn where the model is unavailable (the fallback is announced), then stuck: the person is
     * asked before the stronger model takes over, as the engine does when `when` is "ask".
     */
    async stuckTurn(sessionId: string, turn: Turn): Promise<Ended> {
        const fallback = this.fallback[0]
        if (fallback) this.announce(sessionId, 'build', 'fallback', fallback)
        await this.wire.stream(sessionId, 'The same test failed three times. ', turn)
        const name = this.roles.get('escalate')
        const p = name ? this.base.profile(name) : undefined
        if (!p) return { text: 'The same test failed three times.' }
        const result = (await this.wire.request(
            'session/request_permission',
            {
                sessionId,
                toolCall: {
                    toolCallId: 'esc1',
                    title: `Switch to ${p.model}`,
                    kind: 'switch_mode',
                },
                options: [
                    { optionId: 'allow_once', name: 'Allow', kind: 'allow_once' },
                    { optionId: 'reject_once', name: 'Keep going', kind: 'reject_once' },
                ],
                _meta: {
                    saya: {
                        escalation: {
                            profile: p.name,
                            model: p.model,
                            reason: 'The same test failed three times in a row.',
                        },
                    },
                },
            },
            turn
        )) as { outcome?: { outcome?: string; optionId?: string } } | undefined
        const allowed = result?.outcome?.optionId === 'allow_once'
        if (allowed) this.escalate(sessionId)
        const closing = allowed
            ? 'Continuing with the stronger model.'
            : 'Keeping going on the current model.'
        await this.wire.stream(sessionId, closing, turn)
        return { text: closing }
    }
}

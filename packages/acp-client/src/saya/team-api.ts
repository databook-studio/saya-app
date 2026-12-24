import { Reader } from '../protocol/guards'
import type { ExtensionHost } from './extensions'
import { UNTIMED } from './untimed'
import { parseTeamList, parseTeamMessages, type TeamMessage, type Worker } from './team'

export type TeamControlAction = 'pause' | 'resume' | 'cancel'

/** `_saya/team/review`: what a writing worker changed in its own checkout. */
export interface TeamReview {
    files: { path: string; added: number; removed: number }[]
    diff: string
    truncated: boolean
}

/** `_saya/team/apply`: the worker's changes were applied to the folder. */
export interface TeamApply {
    applied: boolean
    files: string[]
}

const hasTeam2 = (c: { saya: { team?: { version: number } } }): boolean =>
    (c.saya.team?.version ?? 0) >= 2

/**
 * The team surface (engine version 2): the workers of a chat, messages between them, and the
 * user's controls. Each call is made only when the engine advertised version 2; the engine
 * decides every limit and refuses with a sentence, which is passed on unchanged.
 */
export class SayaTeam {
    constructor(private readonly host: ExtensionHost) {}

    private call(
        method: string,
        params: unknown,
        signal?: AbortSignal,
        untimed = false
    ): Promise<unknown> {
        this.host.require('_meta.saya.team (version 2)', hasTeam2)
        return this.host.call(method, params, untimed ? { signal, ...UNTIMED } : { signal })
    }

    async list(sessionId: string, signal?: AbortSignal): Promise<Worker[]> {
        const method = '_saya/team/list'
        return parseTeamList(method, await this.call(method, { sessionId }, signal))
    }

    async messages(
        sessionId: string,
        limit?: number,
        signal?: AbortSignal
    ): Promise<TeamMessage[]> {
        const method = '_saya/team/messages'
        const params = limit === undefined ? { sessionId } : { sessionId, limit }
        return parseTeamMessages(method, await this.call(method, params, signal))
    }

    /** The user writes to a worker ("From you"). */
    async send(sessionId: string, workerId: string, text: string, signal?: AbortSignal) {
        const method = '_saya/team/send'
        const result = await this.call(method, { sessionId, workerId, text }, signal)
        return new Reader(method).obj(result, 'result').queued === true
    }

    async control(
        sessionId: string,
        workerId: string,
        action: TeamControlAction,
        signal?: AbortSignal
    ): Promise<string> {
        const method = '_saya/team/control'
        const result = await this.call(method, { sessionId, workerId, action }, signal)
        const r = new Reader(method)
        return r.str(r.obj(result, 'result'), 'status', 'result')
    }

    async review(sessionId: string, workerId: string, signal?: AbortSignal): Promise<TeamReview> {
        const method = '_saya/team/review'
        const r = new Reader(method)
        const answer = await this.call(method, { sessionId, workerId }, signal, true)
        const o = r.obj(answer, 'result')
        return {
            files: r.arr(o, 'files', 'result').map((f, i) => {
                const at = `result.files[${i}]`
                const file = r.obj(f, at)
                return {
                    path: r.str(file, 'path', at),
                    added: r.num(file, 'added', at),
                    removed: r.num(file, 'removed', at),
                }
            }),
            diff: r.str(o, 'diff', 'result'),
            truncated: o.truncated === true,
        }
    }

    /** The engine asks the user first (`session/request_permission`), then applies. */
    async apply(sessionId: string, workerId: string, signal?: AbortSignal): Promise<TeamApply> {
        const method = '_saya/team/apply'
        const r = new Reader(method)
        const answer = await this.call(method, { sessionId, workerId }, signal, true)
        const o = r.obj(answer, 'result')
        return {
            applied: o.applied === true,
            files: r.arr(o, 'files', 'result').filter((f): f is string => typeof f === 'string'),
        }
    }
}

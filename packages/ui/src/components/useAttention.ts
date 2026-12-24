import type { AcpClient } from '@saya/acp-client'
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { ApprovalBroker, PendingApproval } from '../state/approvals'
import type { ChildMap } from '../state/children'
import { useApprovals } from '../state/hooks'
import { routeOf, waitingParents } from '../state/team'
import { questionsFor, type PendingQuestion, type QuestionBroker } from '../state/questions'

/** What waits on the person across every chat: approvals and the agent's questions. */
export interface Attention {
    approvals: readonly PendingApproval[]
    broker: ApprovalBroker
    questions: readonly PendingQuestion[]
    asker: QuestionBroker
    /** The chat an approval is shown in: a worker's goes to the chat that owns it. */
    viewOf: (approval: PendingApproval) => string
    /** Chats with anything waiting (the sidebar badge, the app badge). */
    needsYou: ReadonlySet<string>
    /** The chats among them that hold a question. */
    asking: ReadonlySet<string>
}

/** What one chat shows at the end of its transcript: the first thing waiting, and how many more. */
export interface SessionAsks {
    question: PendingQuestion | undefined
    approval: PendingApproval | undefined
    waiting: number
    broker: ApprovalBroker
    asker: QuestionBroker
}

const NO_CHILDREN: ChildMap = {}

export function useAttention(client: AcpClient, children: ChildMap = NO_CHILDREN): Attention {
    const { pending: approvals, broker } = useApprovals(client)
    const asker = questionsFor(client)
    useEffect(() => () => asker.cancelAll(), [asker])
    const questions = useSyncExternalStore(asker.subscribe, asker.getSnapshot)
    return useMemo(() => {
        const asking = new Set(questions.map(q => q.request.sessionId))
        const viewOf = (p: PendingApproval) => routeOf(p.request, children)
        const needsYou = new Set([...asking, ...approvals.map(viewOf), ...waitingParents(children)])
        return { approvals, broker, questions, asker, viewOf, needsYou, asking }
    }, [approvals, broker, questions, asker, children])
}

/** A chat's own share of the attention. A question comes before an approval. */
export function asksFor(attention: Attention, sessionId: string | undefined): SessionAsks {
    const questions = attention.questions.filter(q => q.request.sessionId === sessionId)
    const approvals = attention.approvals.filter(p => attention.viewOf(p) === sessionId)
    return {
        question: questions[0],
        approval: approvals[0],
        waiting: Math.max(0, questions.length + approvals.length - 1),
        broker: attention.broker,
        asker: attention.asker,
    }
}

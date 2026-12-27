import type { SessionView } from '../state/types'
import { ApprovalCard } from '../transcript/ApprovalCard'
import { EscalationCard, isEscalation } from '../transcript/EscalationCard'
import { focusMessageBox } from './focus-box'
import { APPROVE_PLAN, isPlanApproval, PlanApprovalCard } from '../transcript/PlanApprovalCard'
import { QuestionCard } from '../transcript/QuestionCard'
import type { SessionAsks } from './useAttention'

/** The first thing waiting on the person, as a card at the end of the transcript. */
export function Asks({
    asks,
    folder,
    onOpenLink,
    session,
    plan,
}: {
    asks: SessionAsks
    folder: string
    onOpenLink: (url: string) => void
    session: SessionView | undefined
    /** Whether approving starts the work, and what else happens when a plan is approved. */
    plan: { carries: boolean; onApproved: () => void }
}) {
    const { question, approval, waiting, broker, asker } = asks
    // The card goes with its answer, and would take the focus with it.
    const then = (act: () => void) => {
        const from = document.activeElement
        act()
        focusMessageBox(from)
    }
    if (question) {
        return (
            <QuestionCard
                key={`q${question.id}`}
                question={question}
                waiting={waiting}
                onAnswer={(id, text) => then(() => asker.answer(id, text))}
                onSkip={id => then(() => asker.skip(id))}
            />
        )
    }
    if (!approval) return null
    const onChoose = (id: number, optionId: string) => then(() => broker.choose(id, optionId))
    const onDeny = (id: number) => then(() => broker.deny(id))
    if (isEscalation(approval.request))
        return (
            <EscalationCard
                key={approval.id}
                approval={approval}
                waiting={waiting}
                onChoose={onChoose}
                onDeny={onDeny}
            />
        )
    return isPlanApproval(approval.request) ? (
        <PlanApprovalCard
            said={lastAnswer(session)}
            carries={plan.carries}
            key={approval.id}
            approval={approval}
            waiting={waiting}
            onChoose={(id, optionId) => {
                onChoose(id, optionId)
                if (optionId === APPROVE_PLAN) plan.onApproved()
            }}
            onDeny={onDeny}
            onOpenLink={onOpenLink}
        />
    ) : (
        <ApprovalCard
            key={approval.id}
            approval={approval}
            waiting={waiting}
            folder={folder}
            servers={session?.details?.mcpServers.map(s => s.name)}
            onChoose={onChoose}
            onDeny={onDeny}
        />
    )
}

/** What the agent answered since the person last wrote. */
function lastAnswer(session: SessionView | undefined): string | undefined {
    const items = session?.items ?? []
    for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i]!
        if (item.kind === 'agent') return item.text
        if (item.kind === 'user') return undefined
    }
    return undefined
}

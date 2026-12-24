import type { SessionView } from '../state/types'
import { ApprovalCard } from '../transcript/ApprovalCard'
import { EscalationCard, isEscalation } from '../transcript/EscalationCard'
import { isPlanApproval, PlanApprovalCard } from '../transcript/PlanApprovalCard'
import { QuestionCard } from '../transcript/QuestionCard'
import type { SessionAsks } from './useAttention'

/** The first thing waiting on the person, as a card at the end of the transcript. */
export function Asks({
    asks,
    folder,
    onOpenLink,
    session,
}: {
    asks: SessionAsks
    folder: string
    onOpenLink: (url: string) => void
    session: SessionView | undefined
}) {
    const { question, approval, waiting, broker, asker } = asks
    if (question) {
        return (
            <QuestionCard
                key={`q${question.id}`}
                question={question}
                waiting={waiting}
                onAnswer={(id, text) => asker.answer(id, text)}
                onSkip={id => asker.skip(id)}
            />
        )
    }
    if (!approval) return null
    const onChoose = (id: number, optionId: string) => broker.choose(id, optionId)
    const onDeny = (id: number) => broker.deny(id)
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
            key={approval.id}
            approval={approval}
            waiting={waiting}
            onChoose={onChoose}
            onDeny={onDeny}
            onOpenLink={onOpenLink}
        />
    ) : (
        <ApprovalCard
            key={approval.id}
            approval={approval}
            waiting={waiting}
            folder={folder}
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

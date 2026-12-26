import type { SpendingReport } from '@saya/acp-client'
import { useLoad } from '../panel/useLoad'
import { moneyText, spentText } from '../spending/money'
import { uncounted } from '../spending/words'

type Props = {
    read: () => Promise<SpendingReport>
    /** What the app knows until the engine has answered, or when it cannot. */
    otherwise: string | undefined
}

/** What the chat cost by the engine's own count, and its limit when there is one. */
export function ChatCost({ read, otherwise }: Props) {
    const loaded = useLoad(read, 'cost')
    const chat = loaded.state === 'ready' ? loaded.data.chat : undefined
    if (loaded.state !== 'ready' || !chat)
        return otherwise ? (
            <>
                <dt>Cost</dt>
                <dd>{otherwise}</dd>
            </>
        ) : null
    const { amount } = loaded.data.limits.chat
    const left = uncounted(chat.unknownCalls)
    return (
        <>
            <dt>Cost</dt>
            <dd>{spentText(chat.amount)}</dd>
            {chat.estimated > 0 && (
                <>
                    <dt>Of that, estimated</dt>
                    <dd>{spentText(chat.estimated)}</dd>
                </>
            )}
            {amount !== undefined && (
                <>
                    <dt>Limit for each chat</dt>
                    <dd>{moneyText(amount)}</dd>
                </>
            )}
            {left && <dd className="saya-usage-note">{left}</dd>}
        </>
    )
}

import { useContext } from 'react'
import { endText, limitOf, type HelperEnd } from '../state/helper-end'
import { SpendingSettingsContext } from '../transcript/provider-settings'

type Props = {
    /** The chat that started the helper, when the engine said which. */
    parentId: string | undefined
    /** How it stands or ended, when that is known. */
    end: HelperEnd | undefined
    onOpenParent: (sessionId: string) => void
}

/** Takes the composer's place in a helper's record: it was one turn, and nothing can be sent. */
export function HelperNote({ parentId, end, onOpenParent }: Props) {
    const openSpending = useContext(SpendingSettingsContext)
    const words = end && endText(end)
    const limit = end && limitOf(end)
    return (
        <div className="saya-helper-note" role="status">
            <span>Worker chat — read only</span>
            {words && <span>{words}</span>}
            {limit && openSpending && (
                <button type="button" className="saya-btn" onClick={() => openSpending({ limit })}>
                    Raise the limit
                </button>
            )}
            {parentId && (
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="ghost"
                    onClick={() => onOpenParent(parentId)}
                >
                    Back to the parent chat
                </button>
            )}
        </div>
    )
}

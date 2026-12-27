import type { SpendingReport } from '@saya/acp-client'
import { Coins } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { UsagePopover } from '../popover/UsagePopover'
import { IconButton } from '../primitives'
import type { ContextFigures } from '../state/selectors'
import type { SessionView } from '../state/types'
import { ContextRing } from './ContextRing'

/** Wraps a trigger button with a chat's environment and context popover. */
export type ContextSlot = (trigger: ReactNode) => ReactNode

type Props = {
    session: SessionView | undefined
    figures: ContextFigures | undefined
    /** Folder and branch, first on the left. */
    place?: ReactNode
    /** The mode picker, after them. */
    mode?: ReactNode
    /** The Review button, when the engine offers reviews. */
    phaseChips?: ReactNode
    /** The chat's own context popover, anchored on the ring. Absent: the ring only shows. */
    context?: ContextSlot
    /** Asks the engine to summarise older turns (sends `/compact`). */
    onCompact?: () => void
    /** What the chat cost and its limit, where the engine counts it. */
    onReadSpending?: (() => Promise<SpendingReport>) | undefined
}

/** From this share of the window the ring offers Compact. */
const COMPACT_AT = 80

/**
 * Under the composer: folder, branch and mode on the left; the Review button, usage,
 * compact and the context ring on the right. The row wraps in a narrow window.
 */
export function ComposerFooter({
    session,
    figures,
    place,
    mode,
    phaseChips,
    context,
    onCompact,
    onReadSpending,
}: Props) {
    const [usageOpen, setUsageOpen] = useState(false)
    const ring = <ContextRing figures={figures} />
    const idle = !session || session.turn.status === 'idle'
    return (
        <div className="saya-footer">
            {place}
            {mode}
            <span className="saya-footer-gap" aria-hidden="true" />
            {phaseChips}
            {session && (session.totals || onReadSpending) && (
                <UsagePopover
                    open={usageOpen}
                    onOpenChange={setUsageOpen}
                    totals={session.totals}
                    readSpending={onReadSpending}
                >
                    <IconButton label="Session usage" icon={Coins} active={usageOpen} />
                </UsagePopover>
            )}
            {onCompact && idle && figures !== undefined && figures.percent >= COMPACT_AT && (
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="ghost"
                    title="Summarise older turns to free up context"
                    onClick={onCompact}
                >
                    Compact
                </button>
            )}
            {context ? context(ring) : ring}
        </div>
    )
}

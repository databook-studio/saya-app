import * as Popover from '@radix-ui/react-popover'
import type { SpendingReport } from '@saya/acp-client'
import type { ReactNode } from 'react'
import { useRoot } from '../primitives'
import type { UsageTotals } from '../state/totals'
import { formatCost } from '../transcript/rows'
import { formatTokens } from '../utils/format'
import { ChatCost } from './ChatCost'

type Props = {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** The button that anchors and toggles the popover. */
    children: ReactNode
    /** Absent before this app has run a turn in the chat. */
    totals: UsageTotals | undefined
    /** Asks the engine what the chat cost, where it counts that. */
    readSpending?: (() => Promise<SpendingReport>) | undefined
}

/** What the provider reported over this chat's turns, summed. Only what was reported is shown. */
export function UsagePopover({ open, onOpenChange, children, totals, readSpending }: Props) {
    const cost = totals?.cost && formatCost(totals.cost)
    const container = useRoot()
    return (
        <Popover.Root open={open} onOpenChange={onOpenChange}>
            <Popover.Trigger asChild>{children}</Popover.Trigger>
            <Popover.Portal container={container}>
                <Popover.Content
                    className="saya-popover"
                    align="end"
                    sideOffset={6}
                    aria-label="Session usage"
                >
                    <h3>Usage this session</h3>
                    <dl className="saya-usage">
                        {totals && (
                            <>
                                <dt>Input</dt>
                                <dd>{`${formatTokens(totals.inputTokens)} tokens`}</dd>
                                <dt>Output</dt>
                                <dd>{`${formatTokens(totals.outputTokens)} tokens`}</dd>
                            </>
                        )}
                        {readSpending ? (
                            <ChatCost read={readSpending} otherwise={cost} />
                        ) : (
                            cost && (
                                <>
                                    <dt>Cost</dt>
                                    <dd>{cost}</dd>
                                </>
                            )
                        )}
                    </dl>
                    {totals?.mixedCost && (
                        <p className="saya-empty">Cost is reported in more than one currency.</p>
                    )}
                    {totals && (
                        <p className="saya-empty">
                            {`${readSpending ? 'Input and output are summed' : 'Summed'} over ${totals.turns} ${totals.turns === 1 ? 'turn' : 'turns'} in this app.`}
                        </p>
                    )}
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    )
}

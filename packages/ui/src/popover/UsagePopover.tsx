import * as Popover from '@radix-ui/react-popover'
import type { ReactNode } from 'react'
import { useRoot } from '../primitives'
import type { UsageTotals } from '../state/totals'
import { formatCost } from '../transcript/rows'
import { formatTokens } from '../utils/format'

type Props = {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** The button that anchors and toggles the popover. */
    children: ReactNode
    totals: UsageTotals
}

/** What the provider reported over this chat's turns, summed. Only what was reported is shown. */
export function UsagePopover({ open, onOpenChange, children, totals }: Props) {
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
                        <dt>Input</dt>
                        <dd>{`${formatTokens(totals.inputTokens)} tokens`}</dd>
                        <dt>Output</dt>
                        <dd>{`${formatTokens(totals.outputTokens)} tokens`}</dd>
                        {totals.cost && (
                            <>
                                <dt>Cost</dt>
                                <dd>{formatCost(totals.cost)}</dd>
                            </>
                        )}
                    </dl>
                    {totals.mixedCost && (
                        <p className="saya-empty">Cost is reported in more than one currency.</p>
                    )}
                    <p className="saya-empty">
                        {`Summed over ${totals.turns} ${totals.turns === 1 ? 'turn' : 'turns'} in this app.`}
                    </p>
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    )
}

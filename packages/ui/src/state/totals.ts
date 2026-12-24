import type { TurnUsage } from '@saya/acp-client'

/** What the provider reported over a session's turns, summed. Cost only when it makes sense. */
export interface UsageTotals {
    inputTokens: number
    outputTokens: number
    /** Turns that reported usage. */
    turns: number
    cost?: { amount: number; currency: string }
    /** Turns reported costs in different currencies: no total is shown, now or later. */
    mixedCost?: true
}

/** Pure: the totals after one more turn. A turn with no usage changes nothing. */
export function addUsage(
    totals: UsageTotals | undefined,
    usage: TurnUsage | undefined
): UsageTotals | undefined {
    if (!usage) return totals
    const next: UsageTotals = {
        inputTokens: (totals?.inputTokens ?? 0) + usage.inputTokens,
        outputTokens: (totals?.outputTokens ?? 0) + usage.outputTokens,
        turns: (totals?.turns ?? 0) + 1,
    }
    let mixed = totals?.mixedCost === true
    let cost = totals?.cost
    if (usage.cost) {
        if (cost && cost.currency !== usage.cost.currency) mixed = true
        else
            cost = {
                amount: (cost?.amount ?? 0) + usage.cost.amount,
                currency: usage.cost.currency,
            }
    }
    if (mixed) next.mixedCost = true
    else if (cost) next.cost = cost
    return next
}

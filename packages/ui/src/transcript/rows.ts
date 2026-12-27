import type { StopReason, ToolKind } from '@saya/acp-client'
import type { TurnRecord } from '../state/turn-log'
import type { ToolCallView, TranscriptItem } from '../state/types'

/** One line of the transcript: an item, or several consecutive tool calls shown as one. */
export type Row =
    | { type: 'item'; key: string; item: TranscriptItem; tool?: ToolCallView; ids: string[] }
    | {
          type: 'group'
          key: string
          id: string
          kind: ToolKind
          tools: ToolCallView[]
          ids: string[]
      }

/** Calls that are noise when repeated; edits and commands always stand alone. */
const GROUPED: readonly ToolKind[] = ['read', 'search', 'fetch']

export function groupRows(
    items: readonly TranscriptItem[],
    tools: Record<string, ToolCallView>
): Row[] {
    const rows: Row[] = []
    for (const item of items) {
        if (item.kind !== 'tool') {
            rows.push({ type: 'item', key: item.id, item, ids: [item.id] })
            continue
        }
        const call = tools[item.toolCallId]
        if (!call) continue
        const last = rows[rows.length - 1]
        if (GROUPED.includes(call.kind) && last?.type === 'group' && last.kind === call.kind) {
            last.tools.push(call)
            last.ids.push(item.id)
        } else if (
            GROUPED.includes(call.kind) &&
            last?.type === 'item' &&
            last.tool?.kind === call.kind
        ) {
            rows[rows.length - 1] = {
                type: 'group',
                key: last.key,
                id: last.key,
                kind: call.kind,
                tools: [last.tool, call],
                ids: [...last.ids, item.id],
            }
        } else {
            rows.push({ type: 'item', key: item.id, item, tool: call, ids: [item.id] })
        }
    }
    return rows
}

export function groupLabel(kind: ToolKind, count: number): string {
    if (kind === 'read') return `Read ${count} files`
    if (kind === 'search') return `Searched ${count} times`
    if (kind === 'fetch') return `Fetched ${count} pages`
    return `${count} tool calls`
}

export function formatDuration(ms: number): string {
    if (ms < 1000) return '<1s'
    const seconds = Math.round(ms / 1000)
    return seconds < 60
        ? `${seconds}s`
        : `${Math.floor(seconds / 60)}m${seconds % 60 ? ` ${seconds % 60}s` : ''}`
}

// A stopped turn is not named here: its reply already ends with "Stopped."
const STOPPED: Partial<Record<StopReason, string>> = {
    max_tokens: 'Reached the length limit',
    max_turn_requests: 'Reached the request limit',
    refusal: 'Declined by the model',
}

const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))

/** "$0.0021" for dollars (more places for small amounts); "2.00 EUR" for anything else. */
export function formatCost(cost: { amount: number; currency: string }): string {
    const places = cost.amount > 0 && cost.amount < 0.01 ? 4 : 2
    const text = cost.amount.toFixed(places)
    return cost.currency === 'USD' ? `$${text}` : `${text} ${cost.currency}`
}

/** The line under a finished turn: how long it took, what it used, why it stopped if unusual. */
export function footerText(turn: TurnRecord): string {
    const parts = [`Worked for ${formatDuration(turn.ms)}`]
    if (turn.usage) {
        parts.push(
            `${compact(turn.usage.inputTokens)} in`,
            `${compact(turn.usage.outputTokens)} out`
        )
        if (turn.usage.cost) parts.push(formatCost(turn.usage.cost))
    } else if (turn.tokens !== undefined) parts.push(`${compact(turn.tokens)} tokens`)
    const why = STOPPED[turn.stopReason]
    if (why) parts.push(why)
    return parts.join(' · ')
}

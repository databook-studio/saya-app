import {
    LIMIT_KINDS,
    RpcError,
    SETTING_LAYERS,
    type LimitKind,
    type SpendingChange,
    type SpendingReport,
    type SpendingSum,
} from '@saya/acp-client'
import { useCallback, useEffect, useState } from 'react'
import { describe } from '../panel/useLoad'
import { FormError } from '../primitives/FormError'
import { Group, Row, SettingsPage } from '../settings/kit'
import { LimitRow } from './LimitRow'
import { moneyText, spentText } from './money'
import { Prices } from './Prices'
import type { SpendingConfig } from './types'
import { lockedText, problemText, uncounted } from './words'

const REFUSED = -32002

/** The engine names the setting in its own terms, which mean nothing here. */
function refusal(error: unknown): string {
    const said = error instanceof RpcError && error.code === REFUSED ? error.detail : ''
    const layer = / is set by the (\w+) layer/.exec(said)?.[1]
    const known = SETTING_LAYERS.find(name => name === layer)
    return known ? lockedText(known) : describe(error)
}

function Spent({ label, sum }: { label: string; sum: SpendingSum }) {
    const { amount, estimated, unknownCalls } = sum
    const help = [
        estimated > 0 && `Of that, ${spentText(estimated)} is an estimate, worked out from prices.`,
        uncounted(unknownCalls),
    ].filter(Boolean)
    return (
        <Row label={label} help={help.length > 0 ? help.join(' ') : undefined}>
            <strong>{spentText(amount)}</strong>
        </Row>
    )
}

const FOR: Record<LimitKind, string> = { chat: 'chat', day: 'day', month: 'month' }

/** What SAYA's work costs, where it stops, and the prices the person knows better. */
export function SpendingPage({ api }: { api: SpendingConfig }) {
    const [report, setReport] = useState<SpendingReport>()
    const [failure, setFailure] = useState<string>()
    const [busy, setBusy] = useState(false)
    const [note, setNote] = useState<string>()
    const load = useCallback(
        () =>
            api.read().then(
                read => {
                    setReport(read)
                    setFailure(undefined)
                },
                (error: unknown) => setFailure(describe(error))
            ),
        [api]
    )
    useEffect(() => void load(), [load])
    const change = async (what: SpendingChange, said: string): Promise<string | undefined> => {
        setBusy(true)
        setNote(undefined)
        try {
            await api.change(what)
            setNote(said)
            await load()
            return undefined
        } catch (error) {
            return refusal(error)
        } finally {
            setBusy(false)
        }
    }
    const setLimit = (kind: LimitKind, amount: number | null) =>
        change(
            { limits: { [kind]: amount } },
            amount === null
                ? `There is no limit for each ${FOR[kind]} now.`
                : `The limit for each ${FOR[kind]} is ${moneyText(amount)}.`
        )
    const { target } = api
    const sums = report && { chat: report.chat, day: report.today, month: report.month }
    return (
        <SettingsPage
            title="Spending"
            description="What the models cost, and where SAYA stops. All amounts are in US dollars."
        >
            {/* There before its words, so that a screen reader says them. */}
            <div role="status">{note && <p className="saya-banner">{note}</p>}</div>
            {!report && !failure && <p className="saya-help">Loading…</p>}
            {failure && <FormError>{failure}</FormError>}
            {report?.problem && (
                <p className="saya-banner" role="status" data-level="warning">
                    {problemText(report.problem)}
                </p>
            )}
            {report && sums && (
                <>
                    <Group title="Spent">
                        <Spent label="Today" sum={report.today} />
                        <Spent label="This month" sum={report.month} />
                    </Group>
                    <Group
                        title="Limits"
                        description="SAYA pauses at a limit, and nothing is lost. A reply that has already started is finished first, so a little more than the limit can be spent."
                    >
                        {LIMIT_KINDS.map(kind => (
                            <LimitRow
                                key={kind}
                                kind={kind}
                                limit={report.limits[kind]}
                                sum={sums[kind]}
                                busy={busy}
                                start={
                                    target !== undefined &&
                                    'limit' in target &&
                                    target.limit === kind
                                }
                                onChange={amount => setLimit(kind, amount)}
                            />
                        ))}
                    </Group>
                    <Prices
                        report={report}
                        busy={busy}
                        start={target && 'model' in target ? target.model : undefined}
                        onChange={change}
                    />
                </>
            )}
        </SettingsPage>
    )
}

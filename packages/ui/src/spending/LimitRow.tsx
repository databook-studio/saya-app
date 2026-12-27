import type { LimitKind, SpendingLimit, SpendingSum } from '@saya/acp-client'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { FormError } from '../primitives/FormError'
import { StatusText } from '../settings/kit'
import { fieldText, moneyText, readMoney } from './money'
import { SpendingMeter } from './SpendingMeter'
import { lockedText, uncounted } from './words'

const LABEL: Record<LimitKind, string> = {
    chat: 'For each chat',
    day: 'For each day',
    month: 'For each month',
}
const REACHED: Record<LimitKind, string> = {
    chat: 'Reached. This chat is paused until you raise it.',
    day: 'Reached. SAYA is paused until you raise it or the day ends.',
    month: 'Reached. SAYA is paused until you raise it or the month ends.',
}
const NAMES: Record<LimitKind, string> = {
    chat: 'Spent in this chat',
    day: 'Spent today',
    month: 'Spent this month',
}

type Props = {
    kind: LimitKind
    limit: SpendingLimit
    /** What was spent against it; absent for the chat limit while no chat is open. */
    sum: SpendingSum | undefined
    busy: boolean
    /** A chat led here to change this one. */
    start: boolean
    /** Resolves to why it could not be done. `null` removes the limit. */
    onChange(amount: number | null): Promise<string | undefined>
}

/** One limit: how it stands, and a box to change it where the person may. */
export function LimitRow({ kind, limit, sum, busy, start, onChange }: Props) {
    const id = useId()
    const box = useRef<HTMLInputElement>(null)
    const { amount, spent, state, editable, layer } = limit
    const saved = amount === undefined ? '' : fieldText(amount)
    const [typed, setTyped] = useState(saved)
    const [before, setBefore] = useState(saved)
    if (before !== saved) {
        setBefore(saved)
        setTyped(saved)
    }
    const [problem, setProblem] = useState<{ text: string; at: number }>()
    useEffect(() => {
        if (!start) return
        box.current?.focus()
        box.current?.select()
        box.current?.scrollIntoView?.({ block: 'center' })
    }, [start])
    const say = (text: string | undefined) =>
        setProblem(last => (text ? { text, at: (last?.at ?? 0) + 1 } : undefined))
    const put = async (next: number | null) => {
        const why = await onChange(next)
        say(why)
        // The button that was pressed is off or gone now.
        if (!why) box.current?.focus()
    }
    const save = async (event: FormEvent) => {
        event.preventDefault()
        const read = readMoney(typed)
        if ('problem' in read) return say(read.problem)
        await put(read.value)
    }
    const left = amount === undefined ? undefined : uncounted(sum?.unknownCalls ?? 0)
    return (
        <form
            className="saya-settings-row saya-spending-limit"
            aria-label={`Limit ${LABEL[kind].toLowerCase()}`}
            noValidate
            onSubmit={event => void save(event)}
        >
            <div className="saya-row-text">
                {editable ? (
                    <label className="saya-label" htmlFor={`${id}-box`}>
                        {LABEL[kind]}
                    </label>
                ) : (
                    <span className="saya-label">{LABEL[kind]}</span>
                )}
                <div id={`${id}-about`} className="saya-spending-about">
                    {amount === undefined ? (
                        <p className="saya-help">No limit.</p>
                    ) : (
                        spent !== undefined && (
                            <SpendingMeter
                                label={NAMES[kind]}
                                spent={spent}
                                limit={amount}
                                state={state}
                            />
                        )
                    )}
                    {state === 'near' && (
                        <StatusText tone="warning">Close to the limit.</StatusText>
                    )}
                    {state === 'reached' && <StatusText tone="error">{REACHED[kind]}</StatusText>}
                    {left && <StatusText tone="warning">{left}</StatusText>}
                    {!editable && <p className="saya-help">{lockedText(layer)}</p>}
                </div>
            </div>
            <div className="saya-row-control">
                {editable ? (
                    <>
                        <span className="saya-spending-box">
                            <span aria-hidden="true">$</span>
                            <input
                                ref={box}
                                id={`${id}-box`}
                                className="saya-input"
                                inputMode="decimal"
                                autoComplete="off"
                                spellCheck={false}
                                placeholder="No limit"
                                aria-describedby={`${id}-about`}
                                value={typed}
                                onChange={event => setTyped(event.target.value)}
                            />
                        </span>
                        <button
                            type="submit"
                            className="saya-btn"
                            aria-label={`Save the limit ${LABEL[kind].toLowerCase()}`}
                            disabled={busy || typed.trim() === '' || typed === saved}
                        >
                            Save
                        </button>
                        {amount !== undefined && (
                            <button
                                type="button"
                                className="saya-btn"
                                data-variant="ghost"
                                aria-label={`Remove the limit ${LABEL[kind].toLowerCase()}`}
                                disabled={busy}
                                onClick={() => void put(null)}
                            >
                                Remove
                            </button>
                        )}
                    </>
                ) : (
                    <span>{amount === undefined ? 'No limit' : moneyText(amount)}</span>
                )}
            </div>
            {problem && (
                <div className="saya-spending-problem">
                    <FormError key={problem.at} field={`${id}-box`}>
                        {problem.text}
                    </FormError>
                </div>
            )}
        </form>
    )
}

import type { SpendingPrice } from '@saya/acp-client'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { FormError } from '../primitives/FormError'
import { visible } from '../utils/visible'
import { fieldText, readMoney } from './money'

type Props = {
    model: string
    /** The price it has now. */
    price?: SpendingPrice | undefined
    busy: boolean
    onSave(price: SpendingPrice): Promise<string | undefined>
    onCancel(): void
}

const FIELDS = [
    ['input', 'Input'],
    ['output', 'Output'],
    ['cachedInput', 'Cached input (optional)'],
] as const
type Field = (typeof FIELDS)[number][0]

const shown = (amount: number | undefined) => (amount === undefined ? '' : fieldText(amount))

/** What a model costs, as its provider's price page says it. */
export function PriceForm({ model, price, busy, onSave, onCancel }: Props) {
    const id = useId()
    const first = useRef<HTMLInputElement>(null)
    const [typed, setTyped] = useState<Record<Field, string>>({
        input: shown(price?.input),
        output: shown(price?.output),
        cachedInput: shown(price?.cachedInput),
    })
    const [problem, setProblem] = useState<{ text: string; field?: Field; at: number }>()
    useEffect(() => first.current?.focus(), [])
    const say = (text: string, field?: Field) =>
        setProblem(last => ({ text, at: (last?.at ?? 0) + 1, ...(field ? { field } : {}) }))
    const save = async (event: FormEvent) => {
        event.preventDefault()
        const read: Partial<Record<Field, number>> = {}
        for (const [field, label] of FIELDS) {
            if (field === 'cachedInput' && typed[field].trim() === '') continue
            const money = readMoney(typed[field])
            if ('problem' in money) return say(`${label}: ${money.problem}`, field)
            read[field] = money.value
        }
        const refused = await onSave({ model, ...read } as SpendingPrice)
        if (refused) say(refused)
    }
    return (
        <form
            className="saya-spending-price"
            aria-label={`Price of ${visible(model)}`}
            noValidate
            onSubmit={event => void save(event)}
        >
            <p className="saya-help" id={`${id}-help`}>
                In US dollars per million tokens. Your provider’s price page lists these.
            </p>
            <div className="saya-spending-fields">
                {FIELDS.map(([field, label], i) => (
                    <div key={field} className="saya-setup-field">
                        <label htmlFor={`${id}-${field}`}>{label}</label>
                        <span className="saya-spending-box">
                            <span aria-hidden="true">$</span>
                            <input
                                ref={i === 0 ? first : undefined}
                                id={`${id}-${field}`}
                                className="saya-input"
                                inputMode="decimal"
                                autoComplete="off"
                                spellCheck={false}
                                aria-describedby={`${id}-help`}
                                value={typed[field]}
                                onChange={event =>
                                    setTyped(all => ({ ...all, [field]: event.target.value }))
                                }
                            />
                        </span>
                    </div>
                ))}
            </div>
            {problem && (
                <FormError
                    key={problem.at}
                    {...(problem.field ? { field: `${id}-${problem.field}` } : {})}
                >
                    {problem.text}
                </FormError>
            )}
            <div className="saya-actions">
                <button type="submit" className="saya-btn" data-variant="primary" disabled={busy}>
                    Save price
                </button>
                <button type="button" className="saya-btn" onClick={onCancel}>
                    Cancel
                </button>
            </div>
        </form>
    )
}

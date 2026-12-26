import type { SpendingChange, SpendingPrice, SpendingReport } from '@saya/acp-client'
import { useEffect, useRef, useState } from 'react'
import { Group, Row } from '../settings/kit'
import { providerName } from '../utils/provider-name'
import { visible } from '../utils/visible'
import { moneyText } from './money'
import { PriceForm } from './PriceForm'
import { callsText, unknownCosts } from './words'

type Props = {
    report: SpendingReport
    busy: boolean
    /** A chat led here to price this model. */
    start: string | undefined
    onChange(change: SpendingChange, said: string): Promise<string | undefined>
}

const priceText = ({ input, output, cachedInput }: SpendingPrice) => {
    const cached = cachedInput === undefined ? '' : `, ${moneyText(cachedInput)} for cached input`
    return `${moneyText(input)} for input, ${moneyText(output)} for output${cached}, per million tokens.`
}

/** The models no limit can count, and the prices the person gave. */
export function Prices({ report, busy, start, onChange }: Props) {
    const [editing, setEditing] = useState(start)
    const [refused, setRefused] = useState<string>()
    // The button pressed is gone afterwards: the focus goes to the model's row, or the title.
    const wanted = useRef<string>(undefined)
    useEffect(() => {
        const model = wanted.current
        if (model === undefined || editing !== undefined || busy) return
        wanted.current = undefined
        const row = document.querySelector<HTMLElement>(`[data-price="${CSS.escape(model)}"]`)
        ;(row ?? document.querySelector<HTMLElement>('.saya-page-title'))?.focus()
    })
    const close = (model: string) => {
        wanted.current = model
        setEditing(undefined)
    }
    const { toPrice, pricedSince } = unknownCosts(report)
    const known = [...report.prices, ...toPrice].some(m => m.model === start)
    const models =
        start && !known ? [...toPrice, { model: start, provider: '', calls: 0 }] : toPrice
    const form = (model: string, price?: SpendingPrice) => (
        <PriceForm
            model={model}
            price={price}
            busy={busy}
            onCancel={() => close(model)}
            onSave={async next => {
                const said = `The price of ${visible(model)} is saved. It counts from the next message on.`
                const why = await onChange({ prices: [next] }, said)
                if (!why) close(model)
                return why
            }}
        />
    )
    const uncountedCalls = (model: string) =>
        pricedSince.filter(m => m.model === model).reduce((n, m) => n + m.calls, 0)
    const remove = async (model: string) => {
        const said = `The price of ${visible(model)} is removed.`
        const why = await onChange({ prices: [{ model, remove: true }] }, said)
        setRefused(why)
        if (!why) close(model)
    }
    return (
        <>
            {(models.length > 0 || report.more > 0) && (
                <Group
                    title="Cost not known"
                    description="SAYA does not know what these models cost, so neither the sums nor the limits count them. A price you enter counts from the next message on."
                >
                    {models.map(({ model, provider, calls }) => (
                        <div key={`${provider} ${model}`}>
                            <Row
                                label={visible(model)}
                                help={[
                                    provider && providerName(provider),
                                    calls > 0 && `${callsText(calls)} this month`,
                                ]
                                    .filter(Boolean)
                                    .join(' · ')}
                            >
                                {editing !== model && (
                                    <button
                                        type="button"
                                        className="saya-btn"
                                        data-price={model}
                                        aria-label={`Enter the price of ${visible(model)}`}
                                        onClick={() => setEditing(model)}
                                    >
                                        Enter price
                                    </button>
                                )}
                            </Row>
                            {editing === model && form(model)}
                        </div>
                    ))}
                    {report.more > 0 && (
                        <p className="saya-settings-row saya-help">
                            {`${report.more} more ${report.more === 1 ? 'model is' : 'models are'} not listed here.`}
                        </p>
                    )}
                </Group>
            )}
            {report.prices.length > 0 && (
                <Group title="Your prices">
                    {report.prices.map(price => {
                        const { model } = price
                        const left = uncountedCalls(model)
                        return (
                            <div key={model}>
                                <Row
                                    label={visible(model)}
                                    help={priceText(price)}
                                    extra={
                                        left > 0 && (
                                            <p className="saya-help">{`${callsText(left)} this month could not be counted.`}</p>
                                        )
                                    }
                                >
                                    {editing !== model && (
                                        <>
                                            <button
                                                type="button"
                                                className="saya-btn"
                                                data-price={model}
                                                aria-label={`Change the price of ${visible(model)}`}
                                                onClick={() => setEditing(model)}
                                            >
                                                Change
                                            </button>
                                            <button
                                                type="button"
                                                className="saya-btn"
                                                data-variant="ghost"
                                                aria-label={`Remove the price of ${visible(model)}`}
                                                disabled={busy}
                                                onClick={() => void remove(model)}
                                            >
                                                Remove
                                            </button>
                                        </>
                                    )}
                                </Row>
                                {editing === model && form(model, price)}
                            </div>
                        )
                    })}
                </Group>
            )}
            {refused && (
                <p className="saya-banner" role="alert" data-level="error">
                    {refused}
                </p>
            )}
        </>
    )
}

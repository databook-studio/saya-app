import type { LimitState } from '@saya/acp-client'
import { moneyText, spentText } from './money'

type Props = { label: string; spent: number; limit: number; state: LimitState | undefined }

/** What is spent of a limit, as words and as a bar. */
export function SpendingMeter({ label, spent, limit, state }: Props) {
    const percent = Math.min(100, Math.floor((spent / limit) * 100))
    const text = `${spentText(spent)} of ${moneyText(limit)}`
    return (
        <div className="saya-meter saya-spending-meter" data-state={state}>
            <div className="saya-meter-line">
                <span>{`${label}: ${text}`}</span>
            </div>
            <span
                className="saya-meter-bar"
                role="meter"
                aria-label={label}
                aria-valuemin={0}
                aria-valuemax={limit}
                aria-valuenow={Math.min(spent, limit)}
                aria-valuetext={`${text}, ${percent} percent`}
            >
                <span className="saya-meter-fill" style={{ width: `${percent}%` }} />
            </span>
        </div>
    )
}

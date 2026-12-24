import type { UsageView } from '../state/types'
import { formatTokens } from '../utils/format'

/** Tokens used against the model's context window, when the engine reports both. */
export function UsageMeter({ usage }: { usage: UsageView | undefined }) {
    if (!usage || usage.size <= 0) return null
    const ratio = Math.min(1, usage.used / usage.size)
    const percent = Math.round(ratio * 100)
    const text = `${formatTokens(usage.used)} / ${formatTokens(usage.size)}`
    return (
        <div className="saya-meter" data-level={ratio >= 0.8 ? 'high' : 'normal'}>
            <div className="saya-meter-line">
                <span>{`${percent}% used`}</span>
                <span>{text}</span>
            </div>
            <span
                className="saya-meter-bar"
                role="meter"
                aria-label="Context used"
                aria-valuemin={0}
                aria-valuemax={usage.size}
                aria-valuenow={Math.min(usage.used, usage.size)}
                aria-valuetext={`${formatTokens(usage.used)} of ${formatTokens(usage.size)} tokens, ${percent} percent`}
            >
                <span className="saya-meter-fill" style={{ width: `${percent}%` }} />
            </span>
        </div>
    )
}

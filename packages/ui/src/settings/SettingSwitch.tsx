import { useState } from 'react'
import { useLoad } from '../panel/useLoad'
import { LAYER_TEXT } from '../providers/advanced-model'
import { ReviewStep } from '../setup/ReviewStep'
import type { SetupApiV2 } from '../setup/types'

type Props = {
    api: SetupApiV2
    /** Starts the engine again so the change takes effect. */
    restart(): void
    field: 'allowBypassInEditors' | 'memoryChoices'
    label: string
    hint: string
    /** Turning it on is risky: it is drawn as a warning while on. */
    danger?: boolean
}

/**
 * One on/off setting the engine keeps in the user's config. A change goes through the same review
 * as the other settings and takes effect when the engine restarts. Shown only when the engine
 * reports the setting.
 */
export function SettingSwitch({ api, restart, field, label, hint, danger = false }: Props) {
    const loaded = useLoad(() => api.settings(), `switch-${field}`)
    const [next, setNext] = useState<boolean>()
    const current = loaded.state === 'ready' ? loaded.data[field] : undefined
    if (!current) return null
    if (next !== undefined)
        return (
            <ReviewStep
                api={api}
                request={{ settings: { [field]: next } }}
                title="What will change in your settings"
                onBack={() => setNext(undefined)}
                onSaved={() => {
                    setNext(undefined)
                    restart()
                }}
            />
        )
    return (
        <div className="saya-field" data-danger={danger && current.value ? 'true' : undefined}>
            <label className="saya-field-main">
                <span className="saya-field-label">{label}</span>
                <input
                    type="checkbox"
                    role="switch"
                    checked={current.value}
                    disabled={!current.editable}
                    onChange={event => setNext(event.target.checked)}
                />
            </label>
            <p className="saya-field-hint">{hint}</p>
            {!current.editable && (
                <p className="saya-field-hint">{`Set by ${LAYER_TEXT[current.layer]}`}</p>
            )}
        </div>
    )
}

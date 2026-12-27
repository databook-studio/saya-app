import { useState } from 'react'
import { useLoad } from '../panel/useLoad'
import { LAYER_TEXT } from '../providers/advanced-model'
import { ReviewStep } from '../setup/ReviewStep'
import type { SetupApiV2 } from '../setup/types'
import { Group, SwitchRow } from './kit'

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
        <Group>
            <SwitchRow
                label={label}
                help={hint}
                checked={current.value}
                disabled={!current.editable}
                danger={danger && current.value}
                onChange={setNext}
                extra={
                    !current.editable && (
                        <p className="saya-help">{`Set by ${LAYER_TEXT[current.layer]}`}</p>
                    )
                }
            />
        </Group>
    )
}

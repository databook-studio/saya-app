import { useId } from 'react'
import type { SettingValue } from '@saya/acp-client'
import { LAYER_TEXT, shownValue, textOf, toValue, type SettingDef } from './advanced-model'

type Props = {
    def: SettingDef
    current: SettingValue
    /** What was typed; absent: untouched. */
    draft: string | undefined
    onChange(text: string): void
}

function Control({
    def,
    id,
    text,
    unset,
    onChange,
}: {
    def: SettingDef
    id: string
    text: string
    unset: boolean
    onChange(text: string): void
}) {
    const kind = def.kind
    if (kind.type === 'bool' || kind.type === 'select') {
        const options =
            kind.type === 'bool'
                ? [
                      { value: 'true', label: 'On' },
                      { value: 'false', label: 'Off' },
                  ]
                : kind.options.map(o => ({ value: o, label: o }))
        return (
            <select
                id={id}
                className="saya-input"
                value={text}
                onChange={event => onChange(event.target.value)}
            >
                {unset && <option value="">Not set</option>}
                {options.map(o => (
                    <option key={o.value} value={o.value}>
                        {o.label}
                    </option>
                ))}
            </select>
        )
    }
    return (
        <input
            id={id}
            className="saya-input"
            type={kind.type === 'number' ? 'number' : 'text'}
            {...(kind.type === 'number'
                ? { step: kind.whole ? 1 : 'any', min: kind.min, max: kind.max }
                : {})}
            value={text}
            spellCheck={false}
            onChange={event => onChange(event.target.value)}
        />
    )
}

/** One setting: its value and the layer that set it; editable only where the config may change it. */
export function SettingRow({ def, current, draft, onChange }: Props) {
    const id = useId()
    const text = draft ?? textOf(current.value)
    const parsed = toValue(def, text)
    // A choice that has no value yet keeps a "Not set" entry, so the field can show it.
    const unset = text === '' || current.value === null
    return (
        <li className="saya-setting-row">
            <label htmlFor={current.editable ? id : undefined}>{def.label}</label>
            <span className="saya-badge" data-tone={current.layer === 'user' ? 'info' : undefined}>
                {LAYER_TEXT[current.layer]}
            </span>
            {current.editable ? (
                <>
                    <Control def={def} id={id} text={text} unset={unset} onChange={onChange} />
                    {current.layer === 'user' && text !== '' && (
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="ghost"
                            onClick={() => onChange('')}
                        >
                            Reset to default
                        </button>
                    )}
                </>
            ) : (
                <>
                    <span className="saya-mono">{shownValue(current.value)}</span>
                    <span className="saya-field-hint">{`Set by ${LAYER_TEXT[current.layer]}`}</span>
                </>
            )}
            <p className="saya-field-hint">{def.hint}</p>
            {!parsed.ok && (
                <p className="saya-field-hint" role="alert">
                    {parsed.message}
                </p>
            )}
        </li>
    )
}

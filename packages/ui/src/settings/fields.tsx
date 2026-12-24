import type { ReactNode } from 'react'

/** One labelled row of a settings page. The control goes inside the label so it is named by it. */
export function Field({
    label,
    hint,
    children,
}: {
    label: string
    hint?: string
    children: ReactNode
}) {
    return (
        <div className="saya-field">
            <label className="saya-field-main">
                <span className="saya-field-label">{label}</span>
                {children}
            </label>
            {hint && <p className="saya-field-hint">{hint}</p>}
        </div>
    )
}

export function Toggle({
    label,
    hint,
    checked,
    onChange,
}: {
    label: string
    hint?: string
    checked: boolean
    onChange: (value: boolean) => void
}) {
    return (
        <Field label={label} hint={hint}>
            <input
                type="checkbox"
                role="switch"
                checked={checked}
                onChange={event => onChange(event.target.checked)}
            />
        </Field>
    )
}

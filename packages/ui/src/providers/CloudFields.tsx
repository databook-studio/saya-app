import type { ProviderPreset } from '@saya/acp-client'
import { Disclosure } from '../settings/kit'
import { validBaseUrl } from '../setup/key-name'
import { cloudFields, type CloudValues } from './cloud'

type Field = ReturnType<typeof cloudFields>[number]

type Props = {
    provider: ProviderPreset
    values: CloudValues
    onChange(values: CloudValues): void
}

/**
 * The route's own questions, as the engine words them: required ones and the way to sign in are
 * shown, the rest sit under "Advanced settings".
 */
export function CloudFields({ provider, values, onChange }: Props) {
    const all = cloudFields(provider)
    const usual = all.filter(f => f.required || f.key === 'auth')
    const rare = all.filter(f => !usual.includes(f))
    const draw = (field: Field) => {
        const id = `saya-cloud-${field.key}`
        const value = values[field.key] ?? ''
        const bad = field.key === 'baseUrl' && value.trim() !== '' && !validBaseUrl(value.trim())
        return (
            <div key={field.key} className="saya-setup-field">
                <label htmlFor={id} data-required={field.required || undefined}>
                    {field.label}
                </label>
                <input
                    id={id}
                    className="saya-input"
                    value={value}
                    required={field.required}
                    aria-invalid={bad || undefined}
                    spellCheck={false}
                    placeholder={field.placeholder}
                    onChange={event => onChange({ ...values, [field.key]: event.target.value })}
                />
                {bad && (
                    <p className="saya-help">
                        Use an http or https address without a user name or password in it.
                    </p>
                )}
            </div>
        )
    }
    return (
        <fieldset className="saya-cloud-fields">
            <legend className="saya-heading">{provider.name} settings</legend>
            {usual.map(draw)}
            {rare.length > 0 && (
                <Disclosure
                    label="Advanced settings"
                    open={rare.some(f => (values[f.key] ?? '') !== '')}
                >
                    {rare.map(draw)}
                </Disclosure>
            )}
        </fieldset>
    )
}

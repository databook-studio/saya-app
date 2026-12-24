import type { ProviderPreset } from '@saya/acp-client'
import { validBaseUrl } from '../setup/key-name'
import { cloudFields, type CloudValues } from './cloud'

type Props = {
    provider: ProviderPreset
    values: CloudValues
    onChange(values: CloudValues): void
}

/** The route's own questions, as the engine words them: required ones marked, usual answers shown. */
export function CloudFields({ provider, values, onChange }: Props) {
    return (
        <fieldset className="saya-setup-field saya-cloud-fields">
            <legend className="saya-section-title">{provider.name} settings</legend>
            {cloudFields(provider).map(field => {
                const id = `saya-cloud-${field.key}`
                const value = values[field.key] ?? ''
                const bad =
                    field.key === 'baseUrl' && value.trim() !== '' && !validBaseUrl(value.trim())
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
                            onChange={event =>
                                onChange({ ...values, [field.key]: event.target.value })
                            }
                        />
                        {bad && (
                            <p className="saya-field-hint">
                                Use an http or https address without a user name or password in it.
                            </p>
                        )}
                    </div>
                )
            })}
        </fieldset>
    )
}

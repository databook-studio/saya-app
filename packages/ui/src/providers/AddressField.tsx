import { useState } from 'react'
import type { ProviderPreset } from '@saya/acp-client'
import { validBaseUrl } from '../setup/key-name'

/** Whether the text is an address the engine can use; blank means "the provider's own". */
export const addressOk = (text: string, required: boolean): boolean =>
    text === '' ? !required : validBaseUrl(text)

type Props = {
    provider: ProviderPreset
    value: string
    onChange(value: string): void
    /** The provider has no usual address: the field is shown and must be filled. */
    required: boolean
}

/** The base URL: the provider's own address is the placeholder, changing it is a disclosure. */
export function AddressField({ provider, value, onChange, required }: Props) {
    const [open, setOpen] = useState(required || value !== '')
    const placeholder =
        provider.defaultBaseUrl ??
        (provider.id === 'ollama' ? 'http://localhost:11434' : 'https://')
    if (!open)
        return (
            <div className="saya-field-actions">
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="ghost"
                    onClick={() => setOpen(true)}
                >
                    Use a custom address
                </button>
            </div>
        )
    return (
        <div className="saya-setup-field">
            <label htmlFor="saya-setup-url">Base URL</label>
            <input
                id="saya-setup-url"
                className="saya-input"
                value={value}
                spellCheck={false}
                placeholder={placeholder}
                onChange={event => onChange(event.target.value)}
            />
            {value !== '' && !validBaseUrl(value) && (
                <p className="saya-field-hint">
                    Use an http or https address without a user name or password in it.
                </p>
            )}
        </div>
    )
}

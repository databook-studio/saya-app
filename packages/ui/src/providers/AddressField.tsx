import type { ProviderPreset } from '@saya/acp-client'
import { Disclosure } from '../settings/kit'
import { validBaseUrl } from '../setup/key-name'

/** Whether the text is an address the engine can use; blank means "the provider's own". */
export const addressOk = (text: string, required: boolean): boolean =>
    text === '' ? !required : validBaseUrl(text)

type Props = {
    provider: ProviderPreset
    value: string
    onChange(value: string): void
    /** True while the address is being typed, false once the field is left. */
    onTyping?(typing: boolean): void
    /** The provider has no usual address: the field is shown and must be filled. */
    required: boolean
}

/** The base URL: the provider's own address is the placeholder; changing it is an advanced setting. */
export function AddressField({ provider, value, onChange, onTyping, required }: Props) {
    const placeholder =
        provider.defaultBaseUrl ??
        (provider.id === 'ollama' ? 'http://localhost:11434' : 'https://')
    const field = (
        <div className="saya-setup-field">
            <label htmlFor="saya-setup-url">Base URL</label>
            <input
                id="saya-setup-url"
                className="saya-input"
                value={value}
                spellCheck={false}
                placeholder={placeholder}
                onChange={event => {
                    onTyping?.(true)
                    onChange(event.target.value)
                }}
                onBlur={() => onTyping?.(false)}
            />
            {value !== '' && !validBaseUrl(value) && (
                <p className="saya-help">
                    Use an http or https address without a user name or password in it.
                </p>
            )}
        </div>
    )
    if (required) return field
    return (
        <Disclosure label="Advanced settings" open={value !== ''}>
            {field}
        </Disclosure>
    )
}

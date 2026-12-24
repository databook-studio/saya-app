import type { RefObject } from 'react'
import { keyStoreName } from './key-store'
import type { KeyInput } from './useKeyInput'

type Props = {
    inputRef: RefObject<HTMLInputElement | null>
    input: KeyInput
    keyName: string
    /** "Save key" stores it now; otherwise the key is stored when the page's action runs. */
    onSave?: (() => void) | undefined
    busy: boolean
}

/** The field a key is typed or pasted into. It is a password field and is emptied after storing. */
export function KeyField({ inputRef, input, keyName, onSave, busy }: Props) {
    return (
        <div className="saya-setup-field">
            <label htmlFor="saya-setup-key">API key</label>
            <div className="saya-setup-key">
                <input
                    id="saya-setup-key"
                    ref={inputRef}
                    className="saya-input"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    onChange={input.onInput}
                />
                <button type="button" className="saya-btn" onClick={() => void input.paste()}>
                    Paste from clipboard
                </button>
                {onSave && (
                    <button
                        type="button"
                        className="saya-btn"
                        disabled={!input.hasKey || busy}
                        onClick={onSave}
                    >
                        Save key
                    </button>
                )}
            </div>
            <p className="saya-help">
                {input.note ??
                    `Kept in your ${keyStoreName()} as “${keyName}”. SAYA never shows it again.`}
            </p>
            {input.failure && (
                <p className="saya-banner" role="alert" data-level="error">
                    {input.failure}
                </p>
            )}
        </div>
    )
}

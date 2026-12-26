import { FormError } from '../primitives/FormError'
import { ExternalLink } from 'lucide-react'
import type { ReactNode, RefObject } from 'react'
import { keyStoreName } from './key-store'
import type { KeyInput } from './useKeyInput'

type Props = {
    inputRef: RefObject<HTMLInputElement | null>
    input: KeyInput
    keyName: string
    /** "Save key" stores it now; otherwise the key is stored when the page's action runs. */
    onSave?: (() => void) | undefined
    busy: boolean
    /** Where a key is got, named; absent: the app cannot open the page. */
    getKey?: { name: string; open(): void } | undefined
    /** What a check said about the key, shown under the field. */
    problem?: ReactNode
}

/** The field a key is typed or pasted into. It is a password field and is emptied after storing. */
export function KeyField({ inputRef, input, keyName, onSave, busy, getKey, problem }: Props) {
    return (
        <div className="saya-setup-field">
            <div className="saya-label-row">
                <label htmlFor="saya-setup-key">API key</label>
                {getKey && (
                    <button type="button" role="link" className="saya-link" onClick={getKey.open}>
                        {`Get a key from ${getKey.name}`}
                        <ExternalLink size={14} aria-hidden="true" />
                    </button>
                )}
            </div>
            <div className="saya-setup-key">
                <input
                    id="saya-setup-key"
                    ref={inputRef}
                    className="saya-input"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={problem ? true : undefined}
                    aria-describedby={problem ? 'saya-key-problem' : undefined}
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
            {problem && <div id="saya-key-problem">{problem}</div>}
            <p className="saya-help">
                {input.note ??
                    `Kept in your ${keyStoreName()} as “${keyName}”. SAYA never shows it again.`}
            </p>
            {input.missing > 0 && (
                <FormError key={input.missing} field="saya-setup-key">
                    The key is missing. Enter it, or clear the tick box if none is needed.
                </FormError>
            )}
            {input.failure && <FormError>{input.failure}</FormError>}
        </div>
    )
}

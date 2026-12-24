import type { ProviderPreset } from '@saya/acp-client'
import { ConfirmDialog } from '../primitives'
import type { ProviderKeys } from '../setup/types'
import { KeyField } from './KeyField'
import { kindOf } from './model'
import type { ProviderKey } from './useProviderKey'

type Props = {
    provider: ProviderPreset
    keys: ProviderKeys
    keyName: string | undefined
    state: ProviderKey
    busy: boolean
    onSave(): void
}

/** Where the key stands (stored, in the environment, optional) and the ways to change it. */
export function KeyPanel({ provider, keys, keyName, state: k, busy, onSave }: Props) {
    return (
        <>
            {k.stored && (
                <div className="saya-setup-field">
                    <p className="saya-field-hint">A key is stored in your system key store.</p>
                    <div className="saya-field-actions">
                        <button
                            type="button"
                            className="saya-btn"
                            onClick={() => k.setReplacing(true)}
                        >
                            Replace key
                        </button>
                        <button
                            type="button"
                            className="saya-btn"
                            onClick={() => k.setAsking(true)}
                        >
                            Remove key
                        </button>
                    </div>
                </div>
            )}
            {!k.stored && k.env && (
                <p className="saya-field-hint">
                    Using {provider.keyEnvVar} from your environment. To remove it, unset the
                    variable.
                </p>
            )}
            {!k.stored && !k.env && k.optional && (
                <label className="saya-setup-check">
                    <input
                        type="checkbox"
                        checked={k.wantsKey}
                        onChange={event => k.setWantsKey(event.target.checked)}
                    />
                    {kindOf(provider) === 'cloud'
                        ? 'Sign in with an API key'
                        : 'This endpoint needs an API key'}
                </label>
            )}
            {k.showField && keyName && (
                <KeyField
                    inputRef={k.keyRef}
                    input={k.input}
                    keyName={keyName}
                    busy={busy}
                    onSave={onSave}
                />
            )}
            {kindOf(provider) === 'key' && keys.openKeyPage && (
                <div className="saya-field-actions">
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="ghost"
                        onClick={() => void k.openPage()}
                    >
                        Get a key
                    </button>
                </div>
            )}
            {k.failure && (
                <p className="saya-banner" role="alert" data-level="error">
                    {k.failure}
                </p>
            )}
            {k.asking && keyName && (
                <ConfirmDialog
                    title="Remove the stored key?"
                    description="SAYA cannot reach this provider until you add a key again. The settings stay as they are."
                    detail={keyName}
                    confirmLabel="Remove"
                    onConfirm={() => void k.remove()}
                    onCancel={() => k.setAsking(false)}
                />
            )}
        </>
    )
}

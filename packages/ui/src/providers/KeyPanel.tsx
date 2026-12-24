import type { ProviderPreset } from '@saya/acp-client'
import { ConfirmDialog } from '../primitives'
import type { ProviderKeys } from '../setup/types'
import { KeyField } from './KeyField'
import { kindOf } from './model'
import { keyStoreName } from './key-store'
import type { ProviderKey } from './useProviderKey'

type Props = {
    provider: ProviderPreset
    keys: ProviderKeys
    keyName: string | undefined
    state: ProviderKey
    busy: boolean
    /** Absent: the key is stored when the step is continued. */
    onSave?: (() => void) | undefined
    /** Whether a stored key is removed here; a provider's own removal may sit elsewhere. */
    removeHere?: boolean
}

/** Where the key stands (stored, in the environment, optional) and the ways to change it. */
export function KeyPanel({
    provider,
    keys,
    keyName,
    state: k,
    busy,
    onSave,
    removeHere = true,
}: Props) {
    return (
        <>
            {k.stored && (
                <div className="saya-setup-field">
                    <p className="saya-help">A key is stored in your {keyStoreName()}.</p>
                    <div className="saya-actions">
                        <button
                            type="button"
                            className="saya-btn"
                            onClick={() => k.setReplacing(true)}
                        >
                            Replace key
                        </button>
                        {removeHere && (
                            <button
                                type="button"
                                className="saya-btn"
                                data-variant="danger-text"
                                onClick={() => k.setAsking(true)}
                            >
                                Remove key
                            </button>
                        )}
                    </div>
                </div>
            )}
            {!k.stored && k.env && (
                <p className="saya-help">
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
                <div className="saya-actions">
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
            {removeHere && k.asking && keyName && (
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

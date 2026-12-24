import type { ReactNode } from 'react'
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
    /** What a check said about the key. */
    problem?: ReactNode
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
    problem,
}: Props) {
    const held = k.stored
        ? `Key kept in ${keyStoreName()}`
        : k.env
          ? `Using the key from ${provider.keyEnvVar ?? 'your environment'}`
          : k.elsewhere === 'file'
            ? 'Using a key kept in a file'
            : k.elsewhere
              ? `Using a key kept in ${keyStoreName()}`
              : undefined
    return (
        <>
            {held && !k.replacing && (
                <div className="saya-actions">
                    <p className="saya-label">{held}</p>
                    <button type="button" className="saya-btn" onClick={() => k.setReplacing(true)}>
                        Replace
                    </button>
                    {k.stored && removeHere && (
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
            )}
            {!held && problem && !k.showField && problem}
            {held && !k.replacing && problem}
            {k.env && !k.replacing && !k.stored && (
                <p className="saya-help">To remove it, unset the variable.</p>
            )}
            {!held && k.optional && (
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
                    getKey={
                        kindOf(provider) === 'key' && keys.openKeyPage
                            ? { name: provider.name, open: () => void k.openPage() }
                            : undefined
                    }
                    problem={problem}
                />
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

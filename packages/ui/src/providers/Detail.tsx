import { useState } from 'react'
import type { ProviderPreset, SetupCheck } from '@saya/acp-client'
import { describe } from '../panel/useLoad'
import { keyNameFor } from '../setup/key-name'
import { isV2, type ProviderKeys, type SetupApi } from '../setup/types'
import { AddressField, addressOk } from './AddressField'
import { CheckResult } from './CheckResult'
import { CloudFields } from './CloudFields'
import { cloudAddressOk, cloudAnswer, cloudNeedsKey, missingCloud, type CloudValues } from './cloud'
import { KeyPanel } from './KeyPanel'
import { kindOf } from './model'
import { ModelPicker } from './ModelPicker'
import type { Choice, Prefill, ProfileDraft } from './types'
import { useModels } from './useModels'
import { useProviderKey } from './useProviderKey'

export type DetailProps = {
    api: SetupApi
    keys: ProviderKeys
    provider: ProviderPreset
    prefill?: Prefill | undefined
    /** The model the engine uses now, offered first when this provider is the active one. */
    activeModel?: string | undefined
    onBack(): void
    onUse(choice: Choice): void
    /** Offered only where profiles are: keeps this provider and model as a named profile. */
    onSaveAsProfile?: ((draft: ProfileDraft) => void) | undefined
    /** A key was stored or removed: the connection facts changed. */
    onKeysChanged(): void
}

/** One provider: its key, address and model, a check before saving, and "Use this provider". */
export function Detail(props: DetailProps) {
    const { api, keys, provider, prefill, activeModel, onBack, onUse, onKeysChanged } = props
    const { onSaveAsProfile } = props
    const kind = kindOf(provider)
    const cloud = kind === 'cloud'
    const keyName = keyNameFor(provider.id)
    const [route, setRoute] = useState<CloudValues>(prefill?.cloud ?? {})
    const key = useProviderKey({
        keys,
        provider,
        keyName,
        onKeysChanged,
        optional: cloud ? !cloudNeedsKey(provider, route) : undefined,
    })
    const [model, setModel] = useState(
        prefill?.model ??
            (provider.connection?.active ? activeModel : undefined) ??
            provider.defaultModel ??
            provider.models?.[0] ??
            ''
    )
    const [address, setAddress] = useState(prefill?.baseUrl ?? '')
    const [label, setLabel] = useState('')
    const [busy, setBusy] = useState(false)
    const [result, setResult] = useState<SetupCheck | { error: string }>()

    const urlRequired = !cloud && (provider.needsBaseUrl || kind === 'compatible')
    const urlOk = cloud ? cloudAddressOk(route) : addressOk(address.trim(), urlRequired)
    const routeReady = !cloud || missingCloud(provider, route).length === 0
    const ready = model.trim() !== '' && urlOk && routeReady && key.ready && !busy
    const baseUrl = !cloud && address.trim() !== '' && urlOk ? address.trim() : undefined
    const answer = cloud ? cloudAnswer(route) : undefined
    const v2 = isV2(api) ? api : undefined
    // A cloud route has no list to ask for: its catalogue is offered as suggestions.
    const models = useModels(cloud ? undefined : v2, provider.id, baseUrl, key.named)

    const save = async () => {
        setBusy(true)
        await key.settle()
        setBusy(false)
    }

    const check = async () => {
        if (!v2) return
        setBusy(true)
        setResult(undefined)
        try {
            const name = await key.settle()
            if (name === 'failed') return
            const request: Parameters<typeof v2.check>[0] = {
                provider: provider.id,
                model: model.trim(),
            }
            if (baseUrl) request.baseUrl = baseUrl
            if (name) request.keyName = name
            if (answer) request.cloud = answer
            setResult(await v2.check(request))
        } catch (e) {
            setResult({ error: describe(e) })
        } finally {
            setBusy(false)
        }
    }

    const use = async () => {
        setBusy(true)
        try {
            const name = await key.settle()
            if (name === 'failed') return
            const choice: Choice = { provider, model: model.trim() }
            if (baseUrl) choice.baseUrl = baseUrl
            if (name) choice.keyName = name
            if (answer) choice.cloud = answer
            if (kind === 'compatible' && label.trim() !== '') choice.label = label.trim()
            onUse(choice)
        } finally {
            setBusy(false)
        }
    }

    const asProfile = async () => {
        if (!onSaveAsProfile) return
        setBusy(true)
        try {
            if ((await key.settle()) === 'failed') return
            onSaveAsProfile({
                provider: provider.id,
                model: model.trim(),
                ...(baseUrl ? { baseUrl } : {}),
            })
        } finally {
            setBusy(false)
        }
    }

    const takeBack = async () => {
        setResult(undefined)
        await key.remove()
    }

    return (
        <div className="saya-provider-detail">
            <div className="saya-field-actions">
                <button type="button" className="saya-btn" data-variant="ghost" onClick={onBack}>
                    Back to list
                </button>
            </div>
            <h3 className="saya-section-title">{provider.name}</h3>
            {kind === 'compatible' && (
                <div className="saya-setup-field">
                    <label htmlFor="saya-setup-label">Name</label>
                    <input
                        id="saya-setup-label"
                        className="saya-input"
                        value={label}
                        onChange={event => setLabel(event.target.value)}
                    />
                    <p className="saya-field-hint">
                        Only shown here, to tell your endpoints apart.
                    </p>
                </div>
            )}
            {(!cloud || cloudNeedsKey(provider, route)) && (
                <KeyPanel
                    provider={provider}
                    keys={keys}
                    keyName={keyName}
                    state={key}
                    busy={busy}
                    onSave={() => void save()}
                />
            )}
            {cloud ? (
                <CloudFields provider={provider} values={route} onChange={setRoute} />
            ) : (
                <AddressField
                    provider={provider}
                    value={address}
                    onChange={setAddress}
                    required={urlRequired}
                />
            )}
            <ModelPicker
                provider={provider}
                model={model}
                onModel={value => {
                    setModel(value)
                    setResult(undefined)
                }}
                models={v2 ? models : undefined}
            />
            {result && 'error' in result && (
                <p className="saya-banner" role="alert" data-level="error">
                    {result.error}
                </p>
            )}
            {result && !('error' in result) && (
                <CheckResult
                    result={result}
                    onRemoveKey={
                        key.fresh && result.code === 'auth' ? () => void takeBack() : undefined
                    }
                />
            )}
            <div className="saya-field-actions">
                {v2 && (
                    <button
                        type="button"
                        className="saya-btn"
                        disabled={!ready}
                        onClick={() => void check()}
                    >
                        Check
                    </button>
                )}
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="primary"
                    disabled={!ready}
                    onClick={() => void use()}
                >
                    Use this provider
                </button>
                {onSaveAsProfile && (
                    <button
                        type="button"
                        className="saya-btn"
                        disabled={!ready}
                        onClick={() => void asProfile()}
                    >
                        Save as profile…
                    </button>
                )}
            </div>
        </div>
    )
}

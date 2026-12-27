import { useState } from 'react'
import type { ModelProfile, ProviderPreset, SetupPlanRequest } from '@saya/acp-client'
import { AddressField, addressOk } from '../providers/AddressField'
import { kindOf } from '../providers/model'
import { ModelPicker } from '../providers/ModelPicker'
import { modelShown, useModels } from '../providers/useModels'
import { Select, SettingsPage } from '../settings/kit'
import { keyNameFor } from '../setup/key-name'
import { isV2, type SetupApiPhased } from '../setup/types'
import { connectedProviders, descriptionProblem, nameProblem, upsertRequest } from './profile-model'

export type ModelsPrefill = { provider: string; model: string; baseUrl?: string }

type Props = {
    api: SetupApiPhased
    providers: readonly ProviderPreset[]
    /** Every profile name in use; the one being edited is allowed again. */
    taken: readonly string[]
    edit?: ModelProfile | undefined
    prefill?: ModelsPrefill | undefined
    onReview(request: SetupPlanRequest): void
    onCancel(): void
}

/** A new profile or an edit: provider (one that is connected), model with its facts, name, description. */
export function ProfileForm({ api, providers, taken, edit, prefill, onReview, onCancel }: Props) {
    const start = prefill ?? edit
    const [providerId, setProviderId] = useState(start?.provider ?? '')
    const [typed, setModel] = useState(start?.model ?? '')
    const [suggested, setSuggested] = useState(false)
    const [address, setAddress] = useState(start?.baseUrl ?? '')
    const [typing, setTyping] = useState(false)
    const [name, setName] = useState(edit?.name ?? '')
    const [description, setDescription] = useState(edit?.description ?? '')
    const offered = connectedProviders(providers)
    const choices = providers.find(p => p.id === providerId && !offered.includes(p))
        ? [...offered, providers.find(p => p.id === providerId)!]
        : offered
    const provider = providers.find(p => p.id === providerId)
    const keyName = provider?.connection?.keyStored ? keyNameFor(provider.id) : undefined
    const required =
        provider !== undefined && (provider.needsBaseUrl || kindOf(provider) === 'compatible')
    const baseUrl =
        address.trim() !== '' && addressOk(address.trim(), required) ? address.trim() : undefined
    const v2 = isV2(api) ? api : undefined
    const held = typing && (keyName !== undefined || provider?.connection?.envKey === true)
    const models = useModels(provider ? v2 : undefined, providerId, baseUrl, keyName, held)
    const model = modelShown(typed, suggested, v2 ? models : undefined)
    const others = taken.filter(n => n !== edit?.name)
    const nameIssue = edit ? undefined : nameProblem(name, others)
    const descIssue = descriptionProblem(description)
    const ready =
        provider !== undefined &&
        model.trim() !== '' &&
        addressOk(address.trim(), required) &&
        nameProblem(name, others) === undefined &&
        descIssue === undefined
    const choose = (id: string) => {
        setProviderId(id)
        const next = providers.find(p => p.id === id)
        setModel(next?.defaultModel ?? next?.models?.[0] ?? '')
        setSuggested(true)
        setAddress('')
    }
    return (
        <SettingsPage
            title={edit ? `Edit ${edit.name}` : 'Add a saved model'}
            back={{ to: 'Models', onBack: onCancel }}
            takesFocus
            footer={
                <div className="saya-actions">
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="ghost"
                        onClick={onCancel}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="primary"
                        disabled={!ready}
                        onClick={() =>
                            provider &&
                            onReview(
                                upsertRequest({
                                    name,
                                    provider,
                                    model,
                                    baseUrl: baseUrl ?? '',
                                    description,
                                    keyName:
                                        edit?.provider === provider.id ? edit.keyName : undefined,
                                })
                            )
                        }
                    >
                        Review the change
                    </button>
                </div>
            }
        >
            <div className="saya-setup-field">
                <label htmlFor="saya-profile-provider">Provider</label>
                <Select
                    id="saya-profile-provider"
                    value={providerId}
                    onChange={event => choose(event.target.value)}
                >
                    <option value="" disabled>
                        Choose a provider
                    </option>
                    {choices.map(p => (
                        <option key={p.id} value={p.id}>
                            {p.name}
                        </option>
                    ))}
                </Select>
                <p className="saya-help">
                    Only providers you have connected. Connect one on the Providers page.
                </p>
            </div>
            {provider && (
                <>
                    <AddressField
                        provider={provider}
                        value={address}
                        onChange={setAddress}
                        onTyping={setTyping}
                        required={required}
                    />
                    <ModelPicker
                        provider={provider}
                        model={model}
                        onModel={value => {
                            setModel(value)
                            setSuggested(false)
                        }}
                        models={v2 ? models : undefined}
                    />
                </>
            )}
            <div className="saya-setup-field">
                <label htmlFor="saya-profile-name">Name</label>
                <input
                    id="saya-profile-name"
                    className="saya-input"
                    value={name}
                    disabled={edit !== undefined}
                    spellCheck={false}
                    onChange={event => setName(event.target.value)}
                />
                {name !== '' && nameIssue && <p className="saya-help">{nameIssue}</p>}
            </div>
            <div className="saya-setup-field">
                <label htmlFor="saya-profile-description">Description</label>
                <input
                    id="saya-profile-description"
                    className="saya-input"
                    value={description}
                    onChange={event => setDescription(event.target.value)}
                />
                {descIssue && <p className="saya-help">{descIssue}</p>}
            </div>
        </SettingsPage>
    )
}

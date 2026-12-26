import { useEffect, useRef, useState } from 'react'
import type { ProviderPreset, SetupCheck } from '@saya/acp-client'
import { describe } from '../panel/useLoad'
import { keyNameFor } from '../setup/key-name'
import { isV2, type ProviderKeys, type SetupApi } from '../setup/types'
import { addressOk } from './AddressField'
import { cloudAddressOk, cloudAnswer, cloudNeedsKey, missingCloud, type CloudValues } from './cloud'
import { explain } from './explain'
import { kindOf } from './model'
import type { Choice, Prefill, ProfileDraft } from './types'
import { ownList, reached } from './own-address'
import { modelShown, useModels } from './useModels'
import { useProviderKey } from './useProviderKey'

export type CandidateProps = {
    api: SetupApi
    keys: ProviderKeys
    provider: ProviderPreset
    prefill?: Prefill | undefined
    /** The model the engine uses now, offered first when this provider is the active one. */
    activeModel?: string | undefined
    /** A key was stored or removed: the connection facts changed. */
    onKeysChanged(): void
    /** Where the engine reads the key from, for the provider in use. */
    engineKey?: { source?: string | undefined; name?: string | undefined } | undefined
    /** A check that already failed, shown as soon as the page opens. */
    failed?: SetupCheck | undefined
}

export type Checked = SetupCheck | { error: string }

/** What is being set up for one provider: its key, address and model, and how to check them. */
export function useCandidate(props: CandidateProps) {
    const { api, keys, provider, prefill, activeModel, onKeysChanged } = props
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
        engine: props.engineKey,
    })
    const own = kind === 'compatible' && isV2(api)
    const theirs = prefill?.model ?? (provider.connection?.active ? activeModel : undefined)
    const [typed, setModel] = useState(
        theirs ?? (own ? '' : (provider.defaultModel ?? provider.models?.[0] ?? ''))
    )
    const [suggested, setSuggested] = useState(theirs === undefined)
    const [address, setAddress] = useState(prefill?.baseUrl ?? '')
    const [label, setLabel] = useState(prefill?.label ?? '')
    /** What the person called it, else what it is called. */
    const name = (kind === 'compatible' && label.trim()) || provider.name
    const [typing, setTyping] = useState(false)
    const [busy, setBusy] = useState(false)
    const [result, setResult] = useState<Checked | undefined>(props.failed)
    /** A check the person has walked away from says nothing when it answers. */
    const round = useRef(0)
    useEffect(() => () => void round.current++, [])

    const urlRequired = !cloud && (provider.needsBaseUrl || kind === 'compatible')
    const urlOk = cloud ? cloudAddressOk(route) : addressOk(address.trim(), urlRequired)
    const routeReady = !cloud || missingCloud(provider, route).length === 0
    /** The connection is filled in; the model may still be to pick. */
    const reachable = urlOk && routeReady && key.ready && !busy
    const baseUrl = !cloud && address.trim() !== '' && urlOk ? address.trim() : undefined
    const answer = cloud ? cloudAnswer(route) : undefined
    const v2 = isV2(api) ? api : undefined
    // A cloud route has no list to ask for: its catalogue is offered as suggestions.
    const keyed = key.named !== undefined || provider.connection?.envKey === true
    const held = typing && keyed
    const listed = useModels(cloud ? undefined : v2, provider.id, baseUrl, key.named, held)
    const models = own ? ownList(listed) : listed
    const model = modelShown(typed, suggested, v2 ? models : undefined)
    const ready = model.trim() !== '' && reachable

    const save = async () => {
        setBusy(true)
        await key.settle()
        setBusy(false)
    }

    /**
     * The engine's answer; `undefined` when nothing was checked or the answer is no longer wanted.
     * `address`: only whether the service answers, by its list; no model is asked anything.
     */
    const check = async (what: 'model' | 'address' = 'model'): Promise<Checked | undefined> => {
        if (!v2) return
        const mine = ++round.current
        setBusy(true)
        setResult(undefined)
        let answered: Checked
        try {
            const keyed = await key.settle()
            if (keyed === 'failed') return
            if (what === 'address') {
                const at = { provider: provider.id, refresh: true }
                answered = reached(
                    await v2.models({
                        ...at,
                        ...(baseUrl ? { baseUrl } : {}),
                        ...(keyed ? { keyName: keyed } : {}),
                    })
                )
            } else {
                const request: Parameters<typeof v2.check>[0] = {
                    provider: provider.id,
                    model: model.trim() || typed.trim(),
                }
                if (baseUrl) request.baseUrl = baseUrl
                if (keyed) request.keyName = keyed
                if (answer) request.cloud = answer
                answered = await v2.check(request)
            }
        } catch (e) {
            answered = { error: describe(e) }
        } finally {
            if (mine === round.current) setBusy(false)
        }
        if (mine !== round.current) return
        setResult(answered)
        // A refused key is asked for again, beside what was said about it.
        if (!('error' in answered) && !answered.ok && explain(answered, name).kind === 'key')
            key.setReplacing(true)
        return answered
    }

    const abandon = () => {
        round.current++
        setBusy(false)
        setResult(undefined)
    }

    /** Stores a typed key and describes the choice; `undefined` when the key could not be stored. */
    const choose = async (): Promise<Choice | undefined> => {
        setBusy(true)
        try {
            const keyed = await key.settle()
            if (keyed === 'failed') return
            const choice: Choice = { provider, model: model.trim() }
            if (baseUrl) choice.baseUrl = baseUrl
            if (keyed) choice.keyName = keyed
            if (answer) choice.cloud = answer
            if (kind === 'compatible' && label.trim() !== '') choice.label = label.trim()
            return choice
        } finally {
            setBusy(false)
        }
    }

    const draft = async (): Promise<ProfileDraft | undefined> => {
        setBusy(true)
        try {
            if ((await key.settle()) === 'failed') return
            return { provider: provider.id, model: model.trim(), ...(baseUrl ? { baseUrl } : {}) }
        } finally {
            setBusy(false)
        }
    }

    const takeBack = async () => {
        setResult(undefined)
        await key.remove()
    }

    return {
        api,
        keys,
        provider,
        kind,
        cloud,
        keyName,
        key,
        route,
        setRoute,
        model,
        /** What a connection test can be made with, chosen or not. */
        probeModel: model.trim() || typed.trim(),
        setModel(value: string) {
            setModel(value)
            setSuggested(false)
            setResult(undefined)
        },
        address,
        setAddress,
        setTyping,
        urlRequired,
        name,
        /** A service of the person's own: only it knows which models it has. */
        own,
        label,
        setLabel,
        busy,
        result,
        reachable,
        ready,
        models: v2 ? models : undefined,
        canCheck: v2 !== undefined,
        baseUrl,
        save,
        check,
        abandon,
        choose,
        draft,
        takeBack,
    }
}

export type Candidate = ReturnType<typeof useCandidate>

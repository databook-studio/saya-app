import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProviderPreset, SetupStatus } from '@saya/acp-client'
import { useLoad } from '../panel/useLoad'
import { Advanced } from '../providers/Advanced'
import { Detail } from '../providers/Detail'
import { kindOf, named, shownProblems } from '../providers/model'
import { ownName, serviceOf, withOwnName } from '../providers/own-service'
import type { Outcome } from '../providers/ProviderStatus'
import { ProvidersFlow } from '../providers/ProvidersFlow'
import { requestOf, type Choice, type Prefill, type ProfileDraft } from '../providers/types'
import { ReviewStep } from '../setup/ReviewStep'
import { isPhased, isV2 } from '../setup/types'
import type { ProvidersPage } from './host-types'
import { SettingsPage } from './kit'
import { connected, inUse } from './provider-card'
import { ProviderAdded } from './ProviderAdded'
import { useReturnFocus } from './useReturnFocus'
import { YourProviders } from './YourProviders'

type Props = {
    page: ProvidersPage
    /** Open on this provider's page rather than the list. */
    openOn?: string | undefined
    /** The provider page's "Add to saved models…": opens Settings > Models with the draft. */
    onSaveAsProfile?: ((draft: ProfileDraft) => void) | undefined
    /** Leaves Settings for an empty chat. */
    onStartChat(): void
}

/** How the provider in use is reached, as far as the engine says. */
const savedAt = (status: SetupStatus | undefined, label: string | undefined): Prefill => ({
    ...(status?.baseUrl ? { baseUrl: status.baseUrl } : {}),
    ...(status?.model ? { model: status.model } : {}),
    ...(label ? { label } : {}),
})

type View =
    | { at: 'list' }
    | { at: 'provider'; id: string }
    | { at: 'review'; choice: Choice }
    | { at: 'add' }
    | { at: 'added'; choice: Choice; used: boolean }

/**
 * The restart a new provider needs is put off until the success page is left, so that page is not
 * lost with the engine. Leaving in any way (a button, another page, closing Settings) runs it.
 */
function useOwedRestart(restart: () => void) {
    const owed = useRef(false)
    const latest = useRef(restart)
    useEffect(() => {
        latest.current = restart
    })
    const settle = useCallback(() => {
        if (!owed.current) return
        owed.current = false
        latest.current()
    }, [])
    useEffect(() => settle, [settle])
    const owe = useCallback(() => {
        owed.current = true
    }, [])
    return { owe, settle }
}

/** The providers that are set up, each one's page, and the steps that add another. */
export function ProvidersSection({ page, onSaveAsProfile, onStartChat, openOn }: Props) {
    const { api, keys, hosts, restart } = page
    const [view, setView] = useState<View>(openOn ? { at: 'provider', id: openOn } : { at: 'list' })
    const [round, setRound] = useState(0)
    const [tested, setTested] = useState<ReadonlyMap<string, Outcome>>(new Map())
    const status = useLoad(() => api.status(), 'status', round)
    const providers = useLoad(() => api.providers().then(named), 'providers', round)
    const owed = useOwedRestart(restart)
    const ready = providers.state === 'ready'
    const { root: listRef, returnTo } = useReturnFocus(view.at === 'list', ready)
    const info = status.state === 'ready' ? status.data : undefined
    const own = ownName(page.service?.saved, info)
    const list = providers.state === 'ready' ? withOwnName(providers.data, own) : []
    /** The name goes with the address it was given for. */
    const keepName = (choice: Choice) => {
        if (kindOf(choice.provider) === 'compatible') page.service?.keep(serviceOf(choice))
    }
    const reload = () => setRound(n => n + 1)
    const toList = () => {
        owed.settle()
        setView({ at: 'list' })
    }

    if (view.at === 'add')
        return (
            <ProvidersFlow
                api={api}
                keys={keys}
                hosts={hosts}
                back={{ to: 'Providers', onBack: () => (reload(), toList()) }}
                onSaved={(choice, used) => {
                    if (used) {
                        owed.owe()
                        keepName(choice)
                    }
                    reload()
                    setView({ at: 'added', choice, used })
                }}
            />
        )
    if (view.at === 'added')
        return (
            <ProviderAdded
                choice={view.choice}
                used={view.used}
                onBack={toList}
                onStartChat={onStartChat}
                // The restart stays owed: it would close this window under the next steps.
                onAdd={() => setView({ at: 'add' })}
            />
        )
    // A provider's page starts from the model in use, so it waits to hear which that is.
    const provider =
        view.at === 'provider' && status.state !== 'loading'
            ? list.find(p => p.id === view.id)
            : undefined
    const open = (p: ProviderPreset) => {
        returnTo(p.id)
        setView({ at: 'provider', id: p.id })
    }
    if (view.at === 'review') {
        const { choice } = view
        const env = choice.provider.connection?.envKey ? choice.provider.keyEnvVar : undefined
        return (
            <ReviewStep
                api={api}
                request={requestOf(choice)}
                who={{ name: choice.label ?? choice.provider.name, envVar: env }}
                page={{
                    title: 'Confirm',
                    back: { to: 'Providers', onBack: toList },
                    takesFocus: true,
                }}
                onBack={() => setView({ at: 'provider', id: choice.provider.id })}
                onSaved={() => {
                    keepName(choice)
                    toList()
                    reload()
                    restart()
                }}
            />
        )
    }
    if (provider)
        return (
            <Detail
                key={provider.id}
                api={api}
                keys={keys}
                provider={provider}
                activeModel={inUse(provider, info) ? info?.model : undefined}
                prefill={inUse(provider, info) ? savedAt(info, own) : undefined}
                status={{
                    active: inUse(provider, info),
                    endpointHost: inUse(provider, info) ? info?.endpointHost : undefined,
                    hasKey: info !== undefined && info.keySource !== 'none',
                    keySource: inUse(provider, info) ? info?.keySource : undefined,
                    keyName: inUse(provider, info) ? info?.keyName : undefined,
                }}
                onTested={outcome => setTested(was => new Map(was).set(provider.id, outcome))}
                onBack={toList}
                onKeysChanged={reload}
                onSaveAsProfile={isPhased(api) ? onSaveAsProfile : undefined}
                onUse={choice => setView({ at: 'review', choice })}
            />
        )
    const problems = shownProblems(info?.problems ?? [])
    return (
        <SettingsPage title="Providers" description="Where the models that answer you come from.">
            <div ref={listRef} className="saya-page-column">
                {(status.state === 'loading' || providers.state === 'loading') && (
                    <p role="status">Loading…</p>
                )}
                {[status, providers].map(
                    (load, i) =>
                        load.state === 'error' && (
                            <p key={i} className="saya-banner" role="alert" data-level="error">
                                {load.message}
                            </p>
                        )
                )}
                {problems.length > 0 && (
                    <ul className="saya-setup-problems" aria-label="What needs fixing">
                        {problems.map(p => (
                            <li key={p}>{p}</li>
                        ))}
                    </ul>
                )}
                {ready && (
                    <>
                        <YourProviders
                            providers={connected(list, info)}
                            status={info}
                            tested={tested}
                            onOpen={open}
                        />
                        <div className="saya-actions">
                            <button
                                type="button"
                                className="saya-btn"
                                data-variant="primary"
                                data-return="add"
                                onClick={() => {
                                    returnTo('add')
                                    setView({ at: 'add' })
                                }}
                            >
                                Add a provider
                            </button>
                        </div>
                    </>
                )}
                {isV2(api) && <Advanced api={api} onSaved={restart} />}
            </div>
        </SettingsPage>
    )
}

import { useState, type ReactNode } from 'react'
import type { LocalRuntime, ProviderPreset, SetupCheck } from '@saya/acp-client'
import { useLoad } from '../panel/useLoad'
import { useReturnFocus } from '../settings/useReturnFocus'
import { SettingsPage, StepFooter, Steps } from '../settings/kit'
import { isV2, type ProviderKeys, type SetupApi } from '../setup/types'
import { AddProvider } from './AddProvider'
import { STEPS } from './add-steps'
import { Gallery } from './Gallery'
import { LocalRuntimes } from './LocalRuntimes'
import { named, shownProblems } from './model'
import type { Choice, LocalHosts, Prefill } from './types'

export type ProvidersFlowProps = {
    api: SetupApi
    keys: ProviderKeys
    /** Where extra local hosts are kept; absent: the app keeps none. */
    hosts?: LocalHosts | undefined
    /** What the engine found wrong, shown above the list. */
    problems?: string[]
    /** Given at first run: the words above the list, and the model is then always used. */
    welcome?: ReactNode
    /** Where leaving the flow goes, when there is somewhere to go. */
    back?: { to: string; onBack(): void } | undefined
    /** The settings are written (`used`), or only the key was kept. */
    onSaved(choice: Choice, used: boolean): void
    onSkip?: (() => void) | undefined
    /** Open on the provider in use, with what a check just said about it. */
    failed?: SetupCheck | undefined
}

type View = { provider: ProviderPreset; prefill?: Prefill } | undefined

/** Choose a provider, connect it, pick a model. The same flow at first run and in Settings. */
export function ProvidersFlow(props: ProvidersFlowProps) {
    const { api, keys, hosts, problems = [], welcome, back, onSaved, onSkip, failed } = props
    const [view, setView] = useState<View>()
    /** The person has gone back to the list once. */
    const [left, setLeft] = useState(false)
    const [detected, setDetected] = useState<readonly string[]>([])
    const providers = useLoad(() => api.providers().then(named), 'providers')
    const status = useLoad(() => api.status(), 'status')
    const v2 = isV2(api) ? api : undefined
    const wrong = shownProblems(problems)
    const list = providers.state === 'ready' ? providers.data : []
    const info = status.state === 'ready' ? status.data : undefined
    const activeId = list.find(p => p.connection?.active)?.id ?? info?.provider
    const resumed = failed && !left ? list.find(p => p.id === info?.provider) : undefined
    const saved = info?.baseUrl ? { prefill: { baseUrl: info.baseUrl } } : {}
    const shown: View = view ?? (resumed ? { provider: resumed, ...saved } : undefined)
    const { root, returnTo } = useReturnFocus(!shown, providers.state === 'ready')
    if (failed && !left && !view && (status.state === 'loading' || providers.state === 'loading'))
        return <p role="status">Loading…</p>
    // A provider's page starts from the model in use, so it waits to hear which that is.
    if (shown && status.state !== 'loading')
        return (
            <AddProvider
                key={shown.provider.id}
                api={api}
                keys={keys}
                provider={shown.provider}
                prefill={shown.prefill}
                activeModel={shown.provider.id === activeId ? info?.model : undefined}
                back={back}
                firstRun={welcome !== undefined}
                onKeysChanged={providers.reload}
                onBack={() => {
                    returnTo(shown.provider.id)
                    setView(undefined)
                    setLeft(true)
                }}
                onSaved={onSaved}
                failed={shown === view ? undefined : failed}
            />
        )
    const pickRuntime = (r: LocalRuntime) => {
        const provider = list.find(
            p => p.id === (r.id === 'ollama' ? 'ollama' : 'openai_compatible')
        )
        const model = r.models[0]
        if (provider)
            setView({ provider, prefill: { baseUrl: r.baseUrl, ...(model ? { model } : {}) } })
    }
    return (
        <SettingsPage
            title={welcome === undefined ? 'Add a provider' : 'Choose a provider'}
            description={
                welcome === undefined
                    ? 'The service or program whose models answer you.'
                    : undefined
            }
            back={back}
            // Coming back, the title takes the focus when the chosen row is not there.
            takesFocus={left}
            above={<Steps names={STEPS} current={0} />}
            footer={
                onSkip && (
                    <StepFooter
                        start={
                            <button
                                type="button"
                                className="saya-btn"
                                data-variant="ghost"
                                onClick={onSkip}
                            >
                                Skip for now
                            </button>
                        }
                    />
                )
            }
        >
            {welcome}
            {wrong.length > 0 && (
                <ul className="saya-setup-problems" aria-label="What needs fixing">
                    {wrong.map(p => (
                        <li key={p}>{p}</li>
                    ))}
                </ul>
            )}
            {providers.state === 'loading' && <p role="status">Loading providers…</p>}
            {providers.state === 'error' && (
                <p className="saya-banner" role="alert" data-level="error">
                    {providers.message}
                </p>
            )}
            {providers.state === 'ready' && (
                <div ref={root}>
                    <Gallery
                        providers={list}
                        activeId={activeId}
                        found={detected}
                        onSelect={provider => setView({ provider })}
                        renderLocal={
                            v2 &&
                            (query => (
                                <LocalRuntimes
                                    api={v2}
                                    hosts={hosts}
                                    query={query}
                                    onSelect={pickRuntime}
                                    onFound={setDetected}
                                />
                            ))
                        }
                    />
                </div>
            )}
        </SettingsPage>
    )
}

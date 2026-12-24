import { useLayoutEffect, useRef, useState } from 'react'
import type { LocalRuntime, ProviderPreset } from '@saya/acp-client'
import { useLoad } from '../panel/useLoad'
import { ReviewStep } from '../setup/ReviewStep'
import { isV2, type ProviderKeys, type SetupApi } from '../setup/types'
import { Detail } from './Detail'
import { Gallery } from './Gallery'
import { named, shownProblems } from './model'
import { LocalRuntimes } from './LocalRuntimes'
import {
    prefillOf,
    requestOf,
    type Choice,
    type LocalHosts,
    type Prefill,
    type ProfileDraft,
} from './types'

export type ProvidersFlowProps = {
    api: SetupApi
    keys: ProviderKeys
    /** Where extra local hosts are kept; absent: the app keeps none. */
    hosts?: LocalHosts | undefined
    /** What the engine found wrong, shown above the list. */
    problems?: string[]
    /** The settings are written; the owner restarts the engine. */
    onSaved(): void
    onSkip?(): void
    /** Present only on a page that has profiles: the provider page offers "Save as profile…". */
    onSaveAsProfile?: ((draft: ProfileDraft) => void) | undefined
}

type View =
    | { at: 'list' }
    | { at: 'detail'; provider: ProviderPreset; prefill?: Prefill }
    | { at: 'review'; choice: Choice; back: ProviderPreset }

/** Gallery → provider page → review of the change → save. The same flow at first run and in Settings. */
export function ProvidersFlow({
    api,
    keys,
    hosts,
    problems = [],
    onSaved,
    onSkip,
    onSaveAsProfile,
}: ProvidersFlowProps) {
    const [view, setView] = useState<View>({ at: 'list' })
    const providers = useLoad(() => api.providers().then(named), 'providers')
    const status = useLoad(() => api.status(), 'status')
    const v2 = isV2(api) ? api : undefined
    const wrong = shownProblems(problems)
    // Each step starts at its top, whatever was scrolled to pick it: the page at first run,
    // the panel in Settings.
    const here = useRef<HTMLSpanElement>(null)
    useLayoutEffect(() => {
        for (let el = here.current?.parentElement; el; el = el.parentElement) el.scrollTop = 0
    }, [view.at])
    const anchor = <span ref={here} hidden />
    if (providers.state === 'loading') return <p role="status">Loading providers…</p>
    if (providers.state === 'error')
        return (
            <p className="saya-banner" role="alert" data-level="error">
                {providers.message}
            </p>
        )
    const list = providers.data
    const info = status.state === 'ready' ? status.data : undefined
    const activeId = list.find(p => p.connection?.active)?.id ?? info?.provider
    const open = (provider: ProviderPreset, prefill?: Prefill) =>
        setView({ at: 'detail', provider, ...(prefill ? { prefill } : {}) })
    const pickRuntime = (r: LocalRuntime) => {
        const target = list.find(p => p.id === (r.id === 'ollama' ? 'ollama' : 'openai_compatible'))
        if (target)
            open(target, { baseUrl: r.baseUrl, ...(r.models[0] ? { model: r.models[0] } : {}) })
    }
    if (view.at === 'review')
        return (
            <>
                {anchor}
                <ReviewStep
                    api={api}
                    request={requestOf(view.choice)}
                    title={`What will change for ${view.choice.label ?? view.choice.provider.name}`}
                    onBack={() => open(view.back, prefillOf(view.choice))}
                    onSaved={onSaved}
                />
            </>
        )
    if (view.at === 'detail')
        return (
            <>
                {anchor}
                <Detail
                    key={view.provider.id}
                    api={api}
                    keys={keys}
                    provider={view.provider}
                    prefill={view.prefill}
                    activeModel={view.provider.id === activeId ? info?.model : undefined}
                    onBack={() => setView({ at: 'list' })}
                    onKeysChanged={providers.reload}
                    onSaveAsProfile={onSaveAsProfile}
                    onUse={choice => setView({ at: 'review', choice, back: view.provider })}
                />
            </>
        )
    return (
        <>
            {anchor}
            {onSkip && (
                <>
                    <p className="saya-field-hint">
                        SAYA needs an AI model to work. Pick the service you have a key for, or a
                        model running on this computer. You can change this later in Settings.
                    </p>
                    <div className="saya-field-actions">
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="ghost"
                            onClick={onSkip}
                        >
                            Skip for now
                        </button>
                    </div>
                </>
            )}
            {wrong.length > 0 && (
                <ul className="saya-setup-problems" aria-label="What needs fixing">
                    {wrong.map(p => (
                        <li key={p}>{p}</li>
                    ))}
                </ul>
            )}
            <Gallery
                providers={list}
                activeId={activeId}
                onSelect={p => open(p)}
                renderLocal={
                    v2 &&
                    (query => (
                        <LocalRuntimes
                            api={v2}
                            hosts={hosts}
                            query={query}
                            onSelect={pickRuntime}
                        />
                    ))
                }
            />
        </>
    )
}

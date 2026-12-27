import { FormError } from '../primitives/FormError'
import { useCallback, useEffect, useState } from 'react'
import type { SetupStatus, WebSearchChange, WebSearchStatus, WebSearchTest } from '@saya/acp-client'
import { describe } from '../panel/useLoad'
import { ConfirmDialog } from '../primitives'
import { keyStoreName } from '../providers/key-store'
import { SelectRow, SettingsPage, StatusText } from '../settings/kit'
import type { WebSearchConfig } from './types'
import { useSearchKey } from './useSearchKey'

const NAMES: Record<string, string> = { brave: 'Brave Search', searxng: 'SearXNG' }

type Service = '' | 'brave' | 'searxng'

export const goesTo = (service: Service): string =>
    service === 'brave'
        ? 'When SAYA searches the web, your search words go to Brave.'
        : service === 'searxng'
          ? 'When SAYA searches the web, your search words go to the server at this address.'
          : 'With no search service, SAYA cannot search the web.'

export function WebSearchPage({ api }: { api: WebSearchConfig }) {
    const [current, setCurrent] = useState<WebSearchStatus | null>()
    const [service, setService] = useState<Service>('')
    const [address, setAddress] = useState('')
    const [replacing, setReplacing] = useState(false)
    const [busy, setBusy] = useState<'test' | 'save' | 'remove'>()
    const [result, setResult] = useState<WebSearchTest>()
    const [failure, setFailure] = useState<string>()
    const [note, setNote] = useState<string>()
    /** `key`: a stored key nothing reads any more, offered for deletion. */
    const [asking, setAsking] = useState<'remove' | { key: string; old: boolean }>()

    const show = useCallback(({ webSearch }: SetupStatus) => {
        setCurrent(webSearch ?? null)
        const found = webSearch?.provider
        setService(found === 'brave' || found === 'searxng' ? found : '')
        setAddress(found === 'searxng' ? webSearch!.endpoint : '')
    }, [])
    const load = useCallback(
        () => api.status().then(show, (e: unknown) => setFailure(describe(e))),
        [api, show]
    )
    useEffect(() => {
        void load()
    }, [load])
    const key = useSearchKey(api.keys, current)
    const { ref: keyRef, input } = key
    const haveKey = key.have
    const field = service === 'brave' && (!haveKey || replacing)
    // Only that there is something to plan: the engine judges it.
    const ready =
        service === 'brave'
            ? haveKey || input.hasKey
            : service === 'searxng' && address.trim() !== ''
    const locked = current?.editable === false
    /** The address takes the cursor when the refusal quotes it. */
    const about = (message: string) =>
        service === 'searxng' && address.trim() && message.includes(address.trim())
            ? { field: 'saya-search-address' }
            : {}

    /** Stores a typed key, then plans the change. Nothing is written by a plan. */
    const planned = async () => {
        let change: WebSearchChange = { provider: 'searxng', endpoint: address.trim() }
        if (service === 'brave') {
            const keyName = await key.flush()
            if (keyName === undefined) return undefined
            setReplacing(false)
            change = { provider: 'brave', keyName }
        }
        return (await api.plan(change)).planId
    }

    const act = async (what: 'test' | 'save' | 'remove') => {
        setBusy(what)
        setFailure(undefined)
        setResult(undefined)
        setNote(undefined)
        try {
            if (what === 'remove') {
                const { planId } = await api.plan({ remove: true })
                await api.apply(planId)
                const left = key.left()
                if (left) setAsking({ key: left, old: false })
                setNote('Web search is removed. New chats cannot search the web.')
                return await load()
            }
            const planId = await planned()
            if (planId === undefined) return
            if (what === 'test') return setResult(await api.test(planId))
            await api.apply(planId)
            const replaced = key.saved()
            if (replaced) setAsking({ key: replaced, old: true })
            setNote('Saved. New chats search with it; open chats keep their setting.')
            await load()
        } catch (e) {
            setFailure(describe(e))
        } finally {
            setBusy(undefined)
        }
    }

    const forgetKey = async (name: string) => {
        setAsking(undefined)
        try {
            await key.forget(name)
        } catch {
            setFailure('The stored key could not be deleted.')
        }
    }

    return (
        <SettingsPage title="Web search" description="The service SAYA searches the web with.">
            {note && (
                <p className="saya-banner" role="status">
                    {note}
                </p>
            )}
            {current === undefined && !failure && <p className="saya-help">Loading…</p>}
            {current && (
                <p>
                    <StatusText tone="ok">{`In use: ${NAMES[current.provider] ?? current.provider}`}</StatusText>
                    {current.key?.resolves === false && (
                        <StatusText tone="warning">Its key was not found</StatusText>
                    )}
                </p>
            )}
            {locked && (
                <p className="saya-help">
                    This is set by a stronger setting than your own file, so it cannot be changed
                    here.
                </p>
            )}
            {current !== undefined && !locked && (
                <>
                    <div className="saya-settings-rows">
                        <SelectRow
                            label="Service"
                            help={goesTo(service)}
                            value={service}
                            disabled={busy !== undefined}
                            onChange={value => {
                                setService(value as Service)
                                // What was said was about the other one.
                                setResult(undefined)
                                setFailure(undefined)
                            }}
                        >
                            <option value="">None</option>
                            {api.services.map(s => (
                                <option key={s} value={s}>
                                    {NAMES[s]}
                                </option>
                            ))}
                        </SelectRow>
                    </div>
                    {service === 'searxng' && (
                        <div className="saya-setup-field">
                            <p className="saya-help" id="saya-search-limit">
                                A search service that runs on this computer cannot be used yet, over
                                http or https. The address must start with https and belong to
                                another machine.
                            </p>
                            <label htmlFor="saya-search-address">Address</label>
                            <input
                                id="saya-search-address"
                                aria-describedby="saya-search-limit"
                                className="saya-input"
                                placeholder="https://search.example.com/search"
                                spellCheck={false}
                                autoCapitalize="none"
                                value={address}
                                onChange={e => setAddress(e.target.value)}
                            />
                        </div>
                    )}
                    {field && (
                        <div className="saya-setup-field">
                            <label htmlFor="saya-search-key">API key</label>
                            <input
                                id="saya-search-key"
                                ref={keyRef}
                                className="saya-input"
                                type="password"
                                autoComplete="off"
                                onChange={input.onInput}
                            />
                            <p className="saya-help">{`It is kept in ${keyStoreName()}.`}</p>
                        </div>
                    )}
                    {service === 'brave' && haveKey && !replacing && (
                        <div className="saya-actions">
                            <span className="saya-help">{`A key is stored in ${keyStoreName()}.`}</span>
                            <button
                                type="button"
                                className="saya-btn"
                                onClick={() => setReplacing(true)}
                            >
                                Replace key
                            </button>
                        </div>
                    )}
                </>
            )}
            {result &&
                (result.ok ? (
                    <p role="status">
                        <StatusText tone="ok">{`It works: ${result.results ?? 0} results`}</StatusText>
                    </p>
                ) : (
                    <FormError>
                        <StatusText tone="error">The test failed</StatusText>
                        {result.error && <span className="saya-help">{` ${result.error}`}</span>}
                    </FormError>
                ))}
            {(failure ?? input.failure) && (
                <FormError {...about(failure ?? input.failure!)}>
                    {failure ?? input.failure}
                </FormError>
            )}
            {current !== undefined && !locked && (
                <div className="saya-actions">
                    <button
                        type="button"
                        className="saya-btn"
                        disabled={!ready || busy !== undefined}
                        onClick={() => void act('test')}
                    >
                        {busy === 'test' ? 'Testing…' : 'Test'}
                    </button>
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="primary"
                        disabled={!ready || busy !== undefined}
                        onClick={() => void act('save')}
                    >
                        {busy === 'save' ? 'Saving…' : 'Save'}
                    </button>
                    {current && (
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="danger-text"
                            disabled={busy !== undefined}
                            onClick={() => setAsking('remove')}
                        >
                            Remove
                        </button>
                    )}
                </div>
            )}
            {asking === 'remove' && (
                <ConfirmDialog
                    title="Remove web search?"
                    description="New chats will not be able to search the web."
                    confirmLabel="Remove"
                    danger
                    onConfirm={() => {
                        setAsking(undefined)
                        void act('remove')
                    }}
                    onCancel={() => setAsking(undefined)}
                />
            )}
            {typeof asking === 'object' && (
                <ConfirmDialog
                    title={asking.old ? 'Delete the old search key?' : 'Delete the search key too?'}
                    description={`Nothing reads it now. It is kept in ${keyStoreName()}.`}
                    detail={asking.key}
                    confirmLabel="Delete"
                    danger
                    onConfirm={() => void forgetKey(asking.key)}
                    onCancel={() => setAsking(undefined)}
                />
            )}
        </SettingsPage>
    )
}

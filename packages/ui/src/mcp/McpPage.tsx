import { Server } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { McpList, McpServerRow, McpTestResult, SetupPlan } from '@saya/acp-client'
import { describe } from '../panel/useLoad'
import { keyStoreName } from '../providers/key-store'
import { EmptyState, Group, SettingsPage } from '../settings/kit'
import { draftOf, emptyDraft, entryOf, named, notItsOwn, signingIn, type Draft } from './model'
import { LendDialog, ServerDialogs, type Asking } from './ServerDialogs'
import { ServerForm } from './ServerForm'
import { PageNotes } from './PageNotes'
import { cancelledText } from './TestWaiting'
import { useServerTest } from './useServerTest'
import { ServerReview } from './ServerReview'
import { ServerRow } from './ServerRow'
import { SignIn } from './SignIn'
import type { McpConfig } from './types'

/** Test results for as long as this engine client lives, by what was tested. */
const tested = new WeakMap<object, Map<string, McpTestResult>>()

type View = { at: 'list' } | { at: 'form' } | { at: 'review'; plan: SetupPlan }

type Props = {
    api: McpConfig
    /** The open chat's folder, whose own servers are listed too. */
    cwd: string | undefined
    /** The switches for the open chat. */
    children?: ReactNode
}

export function McpPage({ api, cwd, children }: Props) {
    const [list, setList] = useState<McpList>()
    const [view, setView] = useState<View>({ at: 'list' })
    const [form, setDraft] = useState<Draft>(emptyDraft)
    const [busy, setBusy] = useState<string>()
    const [failure, setFailure] = useState<string>()
    const [note, setNote] = useState<string>()
    const [asking, setAsking] = useState<Asking>()
    const [, setTicks] = useState(0)
    const values = useRef(new Map<number, string>())
    /** Keys stored for a server that is not saved yet: taken back if it never is. */
    const fresh = useRef(new Set<string>())
    const results = tested.get(api.key) ?? new Map<string, McpTestResult>()
    tested.set(api.key, results)

    /** Just saved, and waiting for a sign-in. */
    const [lead, setLead] = useState<string>()
    const load = useCallback(
        () =>
            api.list(cwd).then(
                read => {
                    setList(read)
                    return read
                },
                (e: unknown) => void setFailure(describe(e))
            ),
        [api, cwd]
    )
    useEffect(() => {
        void load()
    }, [load])

    const tester = useServerTest(api)
    const discard = useCallback(() => {
        for (const name of fresh.current) void api.keys.remove(name).catch(() => undefined)
        fresh.current.clear()
        values.current.clear()
    }, [api])
    useEffect(() => discard, [discard])

    const open = (next: Draft) => {
        setFailure(undefined)
        setNote(undefined)
        setLead(undefined)
        setDraft(next)
        setView({ at: 'form' })
    }
    const close = () => {
        discard()
        setFailure(undefined)
        setView({ at: 'list' })
    }

    /**
     * The engine judges the entry first, with keys by name only. A key that is not the server's
     * own gets its own question; only then are typed values stored, and the plan made again.
     */
    const review = async (lent = false, draft: Draft = form) => {
        setAsking(undefined)
        setBusy('plan')
        setFailure(undefined)
        try {
            const saved = list?.servers.find(s => s.name === draft.name && s.layer !== 'project')
            const { next, store } = named(draft, saved ? draftOf(saved).keys.map(k => k.ref) : [])
            const plan = () => api.plan([entryOf(next, api.signIn !== undefined)])
            let planned = await plan()
            const others = notItsOwn(planned.mcp?.[0])
            if (others.length > 0 && !lent) return setAsking({ lend: others })
            for (const { id, name } of store) {
                await api.keys.store(name, values.current.get(id) ?? '')
                fresh.current.add(name)
            }
            if (store.length > 0) {
                for (const { id } of store) values.current.delete(id)
                setDraft(next)
                planned = await plan()
            }
            setView({ at: 'review', plan: planned })
        } catch (e) {
            setFailure(describe(e))
        } finally {
            setBusy(undefined)
        }
    }

    const setSignIn = (draft: Draft) => {
        const next = signingIn(draft)
        setDraft(next)
        void review(false, next)
    }
    const saved = async (name: string, unused: string[] | undefined) => {
        fresh.current.clear()
        if (unused?.length) setAsking({ keys: unused })
        const now = await load()
        const waits = now?.servers.some(
            s => s.name === name && s.used && s.signInState === 'needed'
        )
        setLead(waits ? name : undefined)
        setNote(
            waits
                ? `${name} is saved. Sign in to use it.`
                : `${name} is saved. It starts in new chats; open chats keep theirs.`
        )
        setView({ at: 'list' })
    }

    const test = async (server: McpServerRow) => {
        setBusy(server.name)
        setFailure(undefined)
        setNote(undefined)
        try {
            const found = await tester.run({ name: server.name, digest: server.digest })
            if (!found) return setNote(cancelledText(api.cancelTest !== undefined))
            results.set(server.digest, found)
        } catch (e) {
            setFailure(describe(e))
            await load()
        } finally {
            setBusy(undefined)
        }
    }

    const remove = async (server: McpServerRow) => {
        setAsking(undefined)
        setBusy(server.name)
        setFailure(undefined)
        try {
            const plan = await api.plan([{ name: server.name, remove: true }])
            const { signInsForgotten: gone, signInsLeft: left } = await api.apply(plan.planId)
            setNote(
                `${server.name} is removed${gone ? ', and its sign-in is forgotten' : ''}. Chats that are open keep it until they are closed.${
                    left ? ` Its sign-in could not be deleted from ${keyStoreName()}.` : ''
                }`
            )
            if (plan.keysNoLongerUsed?.length) setAsking({ keys: plan.keysNoLongerUsed })
            await load()
        } catch (e) {
            setFailure(describe(e))
        } finally {
            setBusy(undefined)
        }
    }

    const forget = async (keys: string[]) => {
        setAsking(undefined)
        try {
            for (const name of keys) await api.keys.remove(name)
        } catch {
            setFailure('A stored key could not be deleted.')
        }
    }

    if (view.at === 'form')
        return (
            <>
                <ServerForm
                    api={api}
                    draft={form}
                    onDraft={setDraft}
                    valuesRef={values}
                    busy={busy === 'plan'}
                    failure={failure}
                    onCancel={close}
                    onContinue={() => void review()}
                />
                <LendDialog
                    asking={asking}
                    name={form.name}
                    onLend={() => void review(true)}
                    onCancel={() => setAsking(undefined)}
                />
            </>
        )
    if (view.at === 'review')
        return (
            <ServerReview
                key={view.plan.planId + view.plan.mcp?.[0]?.digest}
                api={api}
                name={form.name}
                plan={view.plan}
                replaces={
                    !form.original &&
                    view.plan.changes.some(
                        c => c.path === `mcp_servers.${form.name}` && c.before !== undefined
                    )
                }
                onBack={() => setView({ at: 'form' })}
                onSaved={() => void saved(form.name, view.plan.keysNoLongerUsed)}
                onSetSignIn={api.signIn && (() => setSignIn(form))}
                onTested={(digest, found) => {
                    results.set(digest, found)
                    setTicks(n => n + 1)
                }}
            />
        )

    return (
        <SettingsPage title="MCP servers" description="Extra tools from servers you set up.">
            <PageNotes failure={failure} note={note} problem={list?.projectProblem} />
            {!list && !failure && <p className="saya-help">Loading…</p>}
            {list?.servers.length === 0 && (
                <EmptyState icon={Server} title="No MCP servers yet.">
                    A server is a program on this computer or a web address that gives SAYA more
                    tools.
                </EmptyState>
            )}
            {list && list.servers.length > 0 && (
                <Group title="Your servers" card={false}>
                    <ul className="saya-settings-rows" aria-label="Your servers">
                        {list.servers.map(server => (
                            <ServerRow
                                key={`${server.layer}:${server.name}`}
                                server={server}
                                result={results.get(server.digest)}
                                testing={busy === server.name && tester.running}
                                seconds={api.testSeconds}
                                onCancelTest={tester.cancel}
                                busy={busy !== undefined}
                                onTest={() => void test(server)}
                                onEdit={() => open(draftOf(server))}
                                onRemove={() => setAsking({ remove: server })}
                                onSetSignIn={api.signIn && (() => setSignIn(draftOf(server)))}
                            >
                                <SignIn
                                    api={api}
                                    server={server}
                                    lead={lead === server.name}
                                    onChanged={() => {
                                        // Tested before the sign-in changed: no longer true.
                                        results.delete(server.digest)
                                        return load()
                                    }}
                                />
                            </ServerRow>
                        ))}
                    </ul>
                </Group>
            )}
            {list && (
                <div className="saya-actions">
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="primary"
                        onClick={() => open(emptyDraft())}
                    >
                        Add a server
                    </button>
                </div>
            )}
            {children}
            <ServerDialogs
                asking={asking}
                onRemove={server => void remove(server)}
                onForget={keys => void forget(keys)}
                onCancel={() => setAsking(undefined)}
            />
        </SettingsPage>
    )
}

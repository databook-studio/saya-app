import { Server } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { McpList, McpServerRow, McpTestResult, SetupPlan } from '@saya/acp-client'
import { describe } from '../panel/useLoad'
import { ConfirmDialog } from '../primitives'
import { keyStoreName } from '../providers/key-store'
import { EmptyState, Group, SettingsPage } from '../settings/kit'
import { systemOf } from '../utils/platform'
import { draftOf, emptyDraft, entryOf, keyName, row, type Draft } from './model'
import { ServerForm } from './ServerForm'
import { ServerReview } from './ServerReview'
import { ServerRow } from './ServerRow'
import type { McpConfig } from './types'

/** Test results for as long as this engine client lives, by what was tested. */
const tested = new WeakMap<object, Map<string, McpTestResult>>()

type View = { at: 'list' } | { at: 'form' } | { at: 'review'; plan: SetupPlan }
type Asking = { remove: McpServerRow } | { keys: string[] }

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
    const [draft, setDraft] = useState<Draft>(emptyDraft)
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

    const load = useCallback(
        () => api.list(cwd).then(setList, (e: unknown) => setFailure(describe(e))),
        [api, cwd]
    )
    useEffect(() => {
        void load()
    }, [load])

    const discard = useCallback(() => {
        for (const name of fresh.current) void api.keys.remove(name).catch(() => undefined)
        fresh.current.clear()
        values.current.clear()
    }, [api])
    useEffect(() => discard, [discard])

    const open = (next: Draft) => {
        setFailure(undefined)
        setNote(undefined)
        setDraft(next)
        setView({ at: 'form' })
    }
    const close = () => {
        discard()
        setFailure(undefined)
        setView({ at: 'list' })
    }

    /** Stores what was typed, then asks the engine what the server would be. */
    const review = async () => {
        setBusy('plan')
        setFailure(undefined)
        try {
            const saved = list?.servers.find(s => s.name === draft.original)
            const had = saved ? draftOf(saved).keys.map(k => k.ref) : []
            let next = draft
            for (const k of draft.keys.filter(k => k.source === 'new')) {
                // Never over a key the saved server uses: that one stays until Save.
                let name = keyName(draft.name, k.name.trim())
                for (let n = 2; had.includes(name); n++)
                    name = keyName(draft.name, `${k.name.trim()}.${n}`)
                await api.keys.store(name, values.current.get(k.id) ?? '')
                values.current.delete(k.id)
                fresh.current.add(name)
                const kept = { ...row(k.name, 'keep', name), id: k.id }
                next = { ...next, keys: next.keys.map(o => (o.id === k.id ? kept : o)) }
                setDraft(next)
            }
            setView({ at: 'review', plan: await api.plan([entryOf(next, systemOf())]) })
        } catch (e) {
            setFailure(describe(e))
        } finally {
            setBusy(undefined)
        }
    }

    const test = async (server: McpServerRow) => {
        setBusy(server.name)
        setFailure(undefined)
        try {
            const found = await api.test({ name: server.name, digest: server.digest })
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
            await api.apply(plan.planId)
            setNote(`${server.name} is removed. Chats that are open keep it until they are closed.`)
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

    const taken = (list?.servers ?? []).filter(s => s.layer !== 'project').map(s => s.name)
    if (view.at === 'form')
        return (
            <ServerForm
                api={api}
                draft={draft}
                onDraft={setDraft}
                valuesRef={values}
                taken={taken}
                busy={busy === 'plan'}
                failure={failure}
                onCancel={close}
                onContinue={() => void review()}
            />
        )
    if (view.at === 'review')
        return (
            <ServerReview
                api={api}
                name={draft.name}
                plan={view.plan}
                onBack={() => setView({ at: 'form' })}
                onSaved={() => {
                    fresh.current.clear()
                    const unused = view.plan.keysNoLongerUsed
                    if (unused?.length) setAsking({ keys: unused })
                    setNote(
                        `${draft.name} is saved. It starts in new chats; open chats keep theirs.`
                    )
                    setView({ at: 'list' })
                    void load()
                }}
                onTested={(digest, found) => {
                    results.set(digest, found)
                    setTicks(n => n + 1)
                }}
            />
        )

    const full = taken.length >= api.max
    return (
        <SettingsPage title="MCP servers" description="Extra tools from servers you set up.">
            {failure && (
                <p className="saya-banner" role="alert" data-level="error">
                    {failure}
                </p>
            )}
            {note && (
                <p className="saya-banner" role="status">
                    {note}
                </p>
            )}
            {list?.projectProblem && (
                <p className="saya-banner" role="status" data-level="warning">
                    {list.projectProblem}
                </p>
            )}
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
                                testing={busy === server.name}
                                busy={busy !== undefined}
                                onTest={() => void test(server)}
                                onEdit={() => open(draftOf(server))}
                                onRemove={() => setAsking({ remove: server })}
                            />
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
                        disabled={full}
                        onClick={() => open(emptyDraft())}
                    >
                        Add a server
                    </button>
                    {full && <span className="saya-help">{`At most ${api.max} servers.`}</span>}
                </div>
            )}
            {children}
            {asking && 'remove' in asking && (
                <ConfirmDialog
                    title={`Remove ${asking.remove.name}?`}
                    description="New chats will not have it. Chats that are open keep it until they are closed."
                    confirmLabel="Remove"
                    danger
                    onConfirm={() => void remove(asking.remove)}
                    onCancel={() => setAsking(undefined)}
                />
            )}
            {asking && 'keys' in asking && (
                <ConfirmDialog
                    title="Delete its stored keys too?"
                    description={`Nothing else uses them. They are in ${keyStoreName()}.`}
                    detail={asking.keys.join('\n')}
                    confirmLabel="Delete"
                    danger
                    onConfirm={() => void forget(asking.keys)}
                    onCancel={() => setAsking(undefined)}
                />
            )}
        </SettingsPage>
    )
}

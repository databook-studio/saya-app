import type { MemoryItem, MemoryScope } from '@saya/acp-client'
import { useState, type FormEvent } from 'react'
import { FileActions } from '../pages/FileActions'
import { describe } from '../panel/useLoad'
import { ConfirmDialog } from '../primitives'
import type { SetupApiV2 } from '../setup/types'
import type { ChatPages } from './chat-pages'
import { SettingSwitch } from './SettingSwitch'

type Props = {
    pages: ChatPages & Required<Pick<ChatPages, 'memory'>>
    /** Present when the engine's setup can be used to change `[memory] choices`. */
    setup?: { api: SetupApiV2; restart(): void } | undefined
}

const SECTIONS: readonly { scope: MemoryScope; title: string; add: string; empty: string }[] = [
    {
        scope: 'everywhere',
        title: 'Everywhere',
        add: 'Remember everywhere',
        empty: 'Nothing is remembered everywhere yet.',
    },
    {
        scope: 'project',
        title: 'This project',
        add: 'Remember for this project',
        empty: 'Nothing is remembered for this folder yet.',
    },
]

/** What SAYA remembers from your choices: listed by scope, added to, and forgotten after asking. */
export function MemorySection({ pages, setup }: Props) {
    const { details, memory, sessionId, files = {}, cwd = '' } = pages
    const [asking, setAsking] = useState<MemoryItem>()
    const [failure, setFailure] = useState<string>()
    const forget = async (item: MemoryItem) => {
        setAsking(undefined)
        setFailure(undefined)
        try {
            await memory.forget(item.id)
        } catch (e) {
            setFailure(describe(e))
        }
    }
    const loaded = sessionId ? details?.memory : undefined
    const items = loaded?.items ?? []
    // An older engine keeps only the folder's lines and cannot add one.
    const scoped = memory.add !== undefined
    const file = loaded?.file
    return (
        <>
            <p className="saya-field-hint">
                Choices and preferences SAYA remembers and applies in its chats. Forgetting one
                removes the line.
            </p>
            {loaded?.choices === false && (
                <p className="saya-banner" data-level="warning">
                    Chats are not using MEMORY.md: your settings turn it off.
                </p>
            )}
            {failure && (
                <p className="saya-banner" role="alert" data-level="error">
                    {failure}
                </p>
            )}
            {!sessionId && <p className="saya-empty">Open a chat to see what is remembered.</p>}
            {sessionId && !loaded && <p className="saya-empty">Loading…</p>}
            {loaded && !scoped && (
                <Items
                    label="Remembered preferences"
                    items={items}
                    empty={SECTIONS[1]!.empty}
                    onForget={setAsking}
                />
            )}
            {loaded &&
                scoped &&
                SECTIONS.map(section => (
                    <section key={section.scope} aria-label={section.title}>
                        <h3 className="saya-section-title">{section.title}</h3>
                        <Items
                            label={`Remembered: ${section.title.toLowerCase()}`}
                            items={items.filter(i => (i.scope ?? 'project') === section.scope)}
                            empty={section.empty}
                            onForget={setAsking}
                        />
                        <AddLine
                            label={section.add}
                            onAdd={text => memory.add!(text, section.scope === 'everywhere')}
                        />
                    </section>
                ))}
            {file && (
                <p className="saya-field-hint">
                    <span className="saya-mono">{file}</span>{' '}
                    <FileActions
                        key={items.length}
                        path={file}
                        folder={cwd}
                        host={files}
                        openLabel="Open MEMORY.md"
                        subject="MEMORY.md"
                    />
                </p>
            )}
            {setup && (
                <SettingSwitch
                    {...setup}
                    field="memoryChoices"
                    label="Remember my choices in chats"
                    hint="Chats read MEMORY.md and may add a line when you state a lasting choice."
                />
            )}
            {asking && (
                <ConfirmDialog
                    title="Forget this preference?"
                    description={
                        asking.scope === 'everywhere'
                            ? 'SAYA stops applying it in every chat.'
                            : 'SAYA stops applying it in this folder.'
                    }
                    detail={asking.text}
                    confirmLabel="Forget"
                    onConfirm={() => void forget(asking)}
                    onCancel={() => setAsking(undefined)}
                />
            )}
        </>
    )
}

type ItemsProps = {
    label: string
    items: readonly MemoryItem[]
    empty: string
    onForget: (item: MemoryItem) => void
}

function Items({ label, items, empty, onForget }: ItemsProps) {
    if (items.length === 0) return <p className="saya-empty">{empty}</p>
    return (
        <ul className="saya-settings-rows" aria-label={label}>
            {items.map(item => (
                <li key={item.id} className="saya-settings-row">
                    <span className="saya-settings-row-main">{item.text}</span>
                    <button
                        type="button"
                        className="saya-btn"
                        aria-label={`Forget ${item.text}`}
                        onClick={() => onForget(item)}
                    >
                        Forget
                    </button>
                </li>
            ))}
        </ul>
    )
}

/** One line to add; the text stays when the engine refuses it. */
function AddLine({ label, onAdd }: { label: string; onAdd: (text: string) => Promise<boolean> }) {
    const [text, setText] = useState('')
    const [busy, setBusy] = useState(false)
    const [said, setSaid] = useState<{ text: string; error: boolean }>()
    const submit = async (event: FormEvent) => {
        event.preventDefault()
        if (!text.trim() || busy) return
        setBusy(true)
        setSaid(undefined)
        try {
            const added = await onAdd(text.trim())
            setText('')
            if (!added) setSaid({ text: 'Already remembered.', error: false })
        } catch (error) {
            setSaid({ text: describe(error), error: true })
        }
        setBusy(false)
    }
    return (
        <form className="saya-pages-actions" onSubmit={event => void submit(event)}>
            <input
                className="saya-pages-line"
                aria-label={label}
                placeholder={label}
                maxLength={400}
                value={text}
                onChange={event => setText(event.target.value)}
            />
            <button type="submit" className="saya-btn" disabled={busy || !text.trim()}>
                Add
            </button>
            {said && (
                <span role={said.error ? 'alert' : 'status'} className="saya-field-hint">
                    {said.text}
                </span>
            )}
        </form>
    )
}

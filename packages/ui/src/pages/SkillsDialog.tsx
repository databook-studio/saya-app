import type { Skill } from '@saya/acp-client'
import * as Dialog from '@radix-ui/react-dialog'
import { useRef } from 'react'
import { withCommand } from '../composer/slash'
import { useLoad } from '../panel/useLoad'
import { useRoot } from '../primitives'
import { NEW_CHAT } from '../state/draft-book'
import type { SayaStore } from '../state/store'
import { FileActions, type FileHost } from './FileActions'

type Props = {
    store: SayaStore
    /** The chat whose skills these are; none before a new chat's first message. */
    sessionId: string | undefined
    folder: string
    host: FileHost
    onClose: () => void
}

const HOW =
    'A skill is a set of instructions that SAYA follows when you ask for it. Put one in a folder of its own, .saya/skills/<name>/SKILL.md in this folder, or in the skills folder beside your SAYA settings.'

/** The skills the chat loaded, what was left out and why, and "Use" to start one. */
export function SkillsDialog({ store, sessionId, folder, host, onClose }: Props) {
    const container = useRoot()
    const byFolder = store.client.capabilities?.saya.skills?.byFolder === true
    const used = useRef(false)
    const use = (name: string) => {
        used.current = true
        store.outbox.book.update(sessionId ?? NEW_CHAT, draft => ({
            ...draft,
            text: withCommand(draft.text, name),
        }))
        onClose()
    }
    return (
        <Dialog.Root open onOpenChange={open => !open && onClose()}>
            <Dialog.Portal container={container}>
                <Dialog.Overlay className="saya-overlay" />
                <Dialog.Content
                    className="saya-dialog saya-pages-dialog"
                    onCloseAutoFocus={event => {
                        if (!used.current) return
                        event.preventDefault()
                        container
                            ?.querySelector<HTMLTextAreaElement>(
                                '[aria-label="Chat in view"] textarea'
                            )
                            ?.focus()
                    }}
                >
                    <Dialog.Title className="saya-dialog-title">Skills</Dialog.Title>
                    <Dialog.Description className="saya-dialog-desc">{HOW}</Dialog.Description>
                    {sessionId || (byFolder && folder) ? (
                        <List
                            store={store}
                            sessionId={sessionId}
                            folder={folder}
                            host={host}
                            onUse={use}
                        />
                    ) : (
                        <p className="saya-empty">
                            Send a first message in a chat to see the skills it loads.
                        </p>
                    )}
                    <div className="saya-approval-actions">
                        <Dialog.Close asChild>
                            <button type="button" className="saya-btn">
                                Close
                            </button>
                        </Dialog.Close>
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    )
}

type ListProps = {
    store: SayaStore
    /** Absent: the folder's skills, for a chat with no session yet. */
    sessionId: string | undefined
    folder: string
    host: FileHost
    onUse: (name: string) => void
}

function List({ store, sessionId, folder, host, onUse }: ListProps) {
    const { saya } = store.client
    const loaded = useLoad(
        () => (sessionId ? saya.skillsList(sessionId) : saya.skillsIn(folder)),
        sessionId ?? `folder:${folder}`
    )
    if (loaded.state === 'loading') return <p className="saya-empty">Loading…</p>
    if (loaded.state === 'error')
        return (
            <p className="saya-banner" role="alert" data-level="error">
                {loaded.message}
            </p>
        )
    const { skills, skipped } = loaded.data
    return (
        <div className="saya-pages-scroll">
            {skills.length === 0 && <p className="saya-empty">No skills yet.</p>}
            {skills.length > 0 && (
                <ul className="saya-settings-rows" aria-label="Skills">
                    {skills.map(skill => (
                        <Row
                            key={skill.name}
                            skill={skill}
                            folder={folder}
                            host={host}
                            onUse={onUse}
                        />
                    ))}
                </ul>
            )}
            {skipped.length > 0 && (
                <section aria-label="Skipped">
                    <h3 className="saya-section-title">Skipped</h3>
                    <ul className="saya-settings-rows">
                        {skipped.map((entry, i) => (
                            <li key={`${entry.path ?? ''}-${i}`} className="saya-settings-row">
                                <span className="saya-settings-row-main">
                                    {entry.path && <span className="saya-mono">{entry.path}</span>}
                                    <span className="saya-field-hint">{entry.reason}</span>
                                </span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    )
}

type RowProps = {
    skill: Skill
    folder: string
    host: FileHost
    onUse: (name: string) => void
}

function Row({ skill, folder, host, onUse }: RowProps) {
    const scope = skill.scope === 'project' ? 'This project' : 'Yours'
    return (
        <li className="saya-settings-row" aria-label={skill.name}>
            <span className="saya-settings-row-main">
                <span>
                    <span className="saya-mono">{skill.name}</span>{' '}
                    <span className="saya-pages-tag">{scope}</span>
                </span>
                <span className="saya-field-hint">{skill.description}</span>
                {skill.package && (
                    <span className="saya-field-hint">{`From ${skill.package}`}</span>
                )}
            </span>
            {skill.path && (
                <FileActions
                    path={skill.path}
                    folder={folder}
                    host={host}
                    openLabel="Show file"
                    subject={skill.name}
                />
            )}
            <button
                type="button"
                className="saya-btn"
                data-variant="primary"
                aria-label={`Use ${skill.name}`}
                onClick={() => onUse(skill.name)}
            >
                Use
            </button>
        </li>
    )
}

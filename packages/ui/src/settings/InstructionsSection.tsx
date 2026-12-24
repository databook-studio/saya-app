import type { Instructions } from '@saya/acp-client'
import { useState, type ReactNode } from 'react'
import { FileActions } from '../pages/FileActions'
import { describe, useLoad } from '../panel/useLoad'
import type { ChatPages, InstructionsApi } from './chat-pages'
import { Group, SettingsPage } from './kit'

type Props = { pages: ChatPages & Required<Pick<ChatPages, 'instructions'>> }

type Draft = { base: Instructions; text: string }

/** Unsaved text outlives the dialog: it is kept until it is saved. */
const drafts = new WeakMap<InstructionsApi['key'], Draft>()

const bytesOf = (text: string) => new TextEncoder().encode(text).length

/** Your standing instructions: read, edited and saved against the version that was read. */
export function InstructionsSection({ pages }: Props) {
    const { instructions } = pages
    const loaded = useLoad(() => instructions.get(), 'instructions')
    const kept = drafts.get(instructions.key)
    const page = (body: ReactNode) => (
        <SettingsPage
            title="Instructions"
            description="What SAYA should always keep in mind, in your own words. Every chat reads it."
        >
            {body}
        </SettingsPage>
    )
    if (loaded.state === 'error' && !kept)
        return page(
            <p className="saya-banner" role="alert" data-level="error">
                {loaded.message}
            </p>
        )
    if (loaded.state !== 'ready') return page(<p className="saya-help">Loading…</p>)
    return page(
        <Editor pages={pages} start={kept ?? { base: loaded.data, text: loaded.data.text }} />
    )
}

function Editor({ pages, start }: Props & { start: Draft }) {
    const { instructions, files = {}, cwd = '' } = pages
    const [draft, setDraft] = useState(start)
    const [busy, setBusy] = useState(false)
    const [saved, setSaved] = useState(false)
    const [failure, setFailure] = useState<string>()
    const [other, setOther] = useState<Instructions>()
    const { base, text } = draft
    const left = base.maxBytes - bytesOf(text)

    const keep = (next: Draft) => {
        setDraft(next)
        if (next.text === next.base.text) drafts.delete(instructions.key)
        else drafts.set(instructions.key, next)
    }

    const save = async (against: string) => {
        setBusy(true)
        setFailure(undefined)
        setOther(undefined)
        try {
            const next = await instructions.set(text, against)
            keep({ base: next, text: next.text })
            setSaved(true)
        } catch (error) {
            // Refused: a different version on disk is the one reason with a way forward.
            const now = await instructions.get().catch(() => undefined)
            if (now && now.digest !== against) setOther(now)
            else setFailure(describe(error))
        }
        setBusy(false)
    }

    return (
        <>
            {!base.enabled && (
                <p className="saya-banner" data-level="warning">
                    Your settings turn personal instructions off, so this is not sent with requests.
                </p>
            )}
            <Group card={false}>
                <textarea
                    className="saya-pages-editor"
                    aria-label="Your instructions"
                    aria-describedby="saya-instructions-size"
                    rows={10}
                    value={text}
                    onChange={event => {
                        setSaved(false)
                        keep({ base, text: event.target.value })
                    }}
                />
                <p id="saya-instructions-size" className="saya-help">
                    {left < 0
                        ? `${-left} bytes over the limit of ${base.maxBytes}`
                        : `${left} bytes left of ${base.maxBytes}`}
                </p>
            </Group>
            {other && (
                <div className="saya-banner" role="alert" data-level="error">
                    <span>The file changed elsewhere, so nothing was saved.</span>
                    <button
                        type="button"
                        className="saya-btn"
                        onClick={() => {
                            keep({ base: other, text: other.text })
                            setOther(undefined)
                        }}
                    >
                        Load that version
                    </button>
                    <button
                        type="button"
                        className="saya-btn"
                        onClick={() => void save(other.digest)}
                    >
                        Save mine over it
                    </button>
                </div>
            )}
            {failure && (
                <p className="saya-banner" role="alert" data-level="error">
                    {failure}
                </p>
            )}
            <div className="saya-actions">
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="primary"
                    disabled={busy || left < 0 || text === base.text}
                    onClick={() => void save(base.digest)}
                >
                    Save
                </button>
                <span role="status" className="saya-help">
                    {saved ? 'Saved.' : ''}
                </span>
            </div>
            <p className="saya-help">
                <span className="saya-mono">{base.file}</span>{' '}
                <FileActions
                    key={base.digest}
                    path={base.file}
                    folder={cwd}
                    host={files}
                    openLabel="Open"
                    subject="instructions.md"
                />
            </p>
        </>
    )
}

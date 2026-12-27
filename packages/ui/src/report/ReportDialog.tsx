import * as Dialog from '@radix-ui/react-dialog'
import { useEffect, useId, useRef, useState } from 'react'
import { useRoot } from '../primitives'
import type { AboutHost } from '../settings/host-types'
import type { EngineState } from '../state/types'
import { reportText, type ReportFacts } from './report'

const REPO = 'https://github.com/databook-studio/saya-app'
/** The new-issue page. The text is never put in the address. */
const NEW_ISSUE = `${REPO}/issues/new?template=bug_report.yml`
/** The private way SECURITY.md names. */
const PRIVATE = `${REPO}/security/advisories/new`

type Props = {
    about: AboutHost | undefined
    engine: EngineState
    lastError: string | undefined
    openExternal: (url: string) => void
    onClose: () => void
}

const made = (facts: ReportFacts, running: string | undefined, lastError: string | undefined) =>
    reportText({ ...facts, engineVersion: running ?? facts.engineVersion, lastError })

/** A report the person can read and change before they take it anywhere. SAYA sends nothing. */
export function ReportDialog({ about, engine, lastError, openExternal, onClose }: Props) {
    const container = useRoot()
    const running = engine.state === 'ready' ? engine.version : undefined
    const [text, setText] = useState(() => made({}, running, lastError))
    const [said, setSaid] = useState<string>()
    const edited = useRef(false)
    const [opener] = useState(() => document.activeElement)
    const fieldId = useId()
    useEffect(() => {
        let live = true
        void about?.info().then(
            info => {
                if (!live || edited.current) return
                // The commit belongs to the engine the app ships, so only to that version.
                const shipped = !running || running === info.engineVersion
                const engineCommit = shipped ? info.engineCommit : undefined
                setText(made({ ...info, engineCommit }, running, lastError))
            },
            () => undefined
        )
        return () => {
            live = false
        }
    }, [about, running, lastError])
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text)
            setSaid('Copied.')
            return true
        } catch {
            setSaid('The text could not be copied. Select it and copy it yourself.')
            return false
        }
    }
    const openIssue = async () => {
        if (!(await copy())) return
        setSaid('Copied. On GitHub, paste it into "SAYA\'s report".')
        openExternal(NEW_ISSUE)
    }
    return (
        <Dialog.Root open onOpenChange={open => !open && onClose()}>
            <Dialog.Portal container={container}>
                <Dialog.Overlay className="saya-overlay" />
                <Dialog.Content
                    className="saya-dialog saya-report"
                    onCloseAutoFocus={event => {
                        event.preventDefault()
                        ;(opener as HTMLElement | null)?.focus()
                    }}
                >
                    <Dialog.Title className="saya-dialog-title">Report a problem</Dialog.Title>
                    <Dialog.Description className="saya-dialog-desc">
                        SAYA sends nothing. Read this, change what you like, then copy it. Open
                        GitHub copies it too: paste it into the new issue. The issue is public.
                    </Dialog.Description>
                    <label htmlFor={fieldId} className="saya-sr-only">
                        Report
                    </label>
                    <textarea
                        id={fieldId}
                        rows={10}
                        value={text}
                        onChange={event => {
                            edited.current = true
                            setText(event.target.value)
                        }}
                    />
                    <p className="saya-help" role="status">
                        {said}
                    </p>
                    <p className="saya-help">
                        For a security problem, do not open a public issue.{' '}
                        <button
                            type="button"
                            className="saya-link"
                            onClick={() => openExternal(PRIVATE)}
                        >
                            Report privately
                        </button>
                    </p>
                    <div className="saya-approval-actions">
                        <button type="button" className="saya-btn" onClick={() => void copy()}>
                            Copy
                        </button>
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="primary"
                            onClick={() => void openIssue()}
                        >
                            Open GitHub
                        </button>
                        <Dialog.Close className="saya-btn" data-variant="ghost">
                            Close
                        </Dialog.Close>
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    )
}

import { GitPullRequestCreate, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { GitCommit } from '../panel/host-types'
import { describe } from '../panel/useLoad'
import { notifyShipped } from './events'
import { PrDialog } from './PrDialog'
import type { ShipHost } from './types'

type Notice = { level: 'info' | 'error'; text: string; url?: string }

type Props = {
    ship: ShipHost
    folder: string
    /** Where the pull request's title starts from. Absent: it starts blank. */
    lastCommit?: ((cwd: string) => Promise<GitCommit | null>) | undefined
}

/** "Push branch" and "Create PR" for the folder in the Changes pane. The host asks before acting. */
export function ShipBar({ ship, folder, lastCommit }: Props) {
    const [busy, setBusy] = useState(false)
    const [writing, setWriting] = useState(false)
    const [suggested, setSuggested] = useState<string>()
    const [notice, setNotice] = useState<Notice | null>(null)

    useEffect(() => {
        if (!writing || !lastCommit) return
        let live = true
        lastCommit(folder).then(
            commit => live && setSuggested(commit?.subject),
            () => undefined
        )
        return () => {
            live = false
        }
    }, [writing, lastCommit, folder])

    const run = async (work: () => Promise<Notice>) => {
        setBusy(true)
        setNotice(null)
        try {
            setNotice(await work())
            notifyShipped()
        } catch (failure) {
            setNotice({ level: 'error', text: describe(failure) })
        } finally {
            setBusy(false)
        }
    }
    const push = () =>
        run(async () => {
            const done = await ship.push(folder)
            return {
                level: 'info',
                text: done.pushed
                    ? `Pushed ${done.branch} to ${done.remote}.`
                    : 'Nothing was pushed.',
            }
        })
    const create = (title: string, body: string) => {
        setWriting(false)
        void run(async () => {
            const done = await ship.createPr(folder, title, body)
            return done.created
                ? {
                      level: 'info',
                      text: 'Pull request created.',
                      ...(done.url ? { url: done.url } : {}),
                  }
                : { level: 'info', text: 'No pull request was created.' }
        })
    }
    return (
        <section aria-label="Publish">
            <div className="saya-git-bar">
                <button
                    type="button"
                    className="saya-btn"
                    disabled={busy}
                    onClick={() => void push()}
                >
                    <Upload size={14} aria-hidden="true" /> Push branch
                </button>
                <button
                    type="button"
                    className="saya-btn"
                    disabled={busy}
                    onClick={() => setWriting(true)}
                >
                    <GitPullRequestCreate size={14} aria-hidden="true" /> Create PR
                </button>
            </div>
            {notice && (
                <p
                    className={notice.level === 'error' ? 'saya-git-error' : 'saya-git-note'}
                    role={notice.level === 'error' ? 'alert' : 'status'}
                >
                    {notice.text}
                    {notice.url && (
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="ghost"
                            onClick={() => ship.openPr(notice.url!)}
                        >
                            Open it
                        </button>
                    )}
                </p>
            )}
            {writing && (
                <PrDialog
                    suggested={suggested}
                    onCreate={create}
                    onCancel={() => setWriting(false)}
                />
            )}
        </section>
    )
}

import { useEffect, useState } from 'react'
import { ReportButton } from '../report/context'
import type { EngineState } from '../state/types'
import type { AboutHost, AppFacts } from './host-types'
import { Group, More, SettingsPage, SwitchRow } from './kit'

type Props = {
    engine: EngineState
    host: AboutHost | undefined
    /** The switch for the daily check; absent where the app cannot update itself. */
    updates: { check: boolean; onChange(check: boolean): void } | undefined
}

const PRIVACY =
    'SAYA asks saya.databookstudio.com for new versions at start and once a day. ' +
    'The server sees your IP address; nothing about you, your chats or your files is sent.'

const PRIVACY_MORE =
    'The server also sees the time and that an updater asked. ' +
    'An update is downloaded only when you ask, from GitHub.'

/** What this build is: app and engine versions, build type, licenses, and how it updates. */
export function AboutSection({ engine, host, updates }: Props) {
    const [facts, setFacts] = useState<AppFacts>()
    const [failed, setFailed] = useState(false)
    useEffect(() => {
        if (!host) return
        let live = true
        host.info().then(
            info => live && setFacts(info),
            () => live && setFailed(true)
        )
        return () => {
            live = false
        }
    }, [host])
    const reported = engine.state === 'ready' ? engine.version : undefined
    const engineVersion = facts?.engineVersion ?? reported
    const engineText =
        engineVersion && facts?.engineCommit
            ? `${engineVersion} (${facts.engineCommit})`
            : engineVersion
    return (
        <SettingsPage title="About" description="This build of SAYA and what ships with it.">
            <span className="saya-logo" data-shape="horizontal" aria-hidden="true" />
            <Group card={false}>
                <dl className="saya-facts">
                    {facts && (
                        <>
                            <dt>App version</dt>
                            <dd>{`${facts.appVersion} Beta`}</dd>
                        </>
                    )}
                    {engineText && (
                        <>
                            <dt>Program version</dt>
                            <dd>{engineText}</dd>
                        </>
                    )}
                    {facts && (
                        <>
                            <dt>Build</dt>
                            <dd>{facts.build === 'release' ? 'Release' : 'Development'}</dd>
                        </>
                    )}
                </dl>
                {failed && <p className="saya-help">The app details could not be read.</p>}
                <div className="saya-actions">
                    <ReportButton />
                </div>
            </Group>
            {updates ? (
                <Group title="Updates">
                    <SwitchRow
                        label="Check for updates"
                        help={PRIVACY}
                        checked={updates.check}
                        onChange={updates.onChange}
                        extra={<More>{PRIVACY_MORE}</More>}
                    />
                </Group>
            ) : (
                <p className="saya-help">Updates: not available in this build</p>
            )}
            <Group title="Licences" card={false}>
                <p className="saya-help">
                    SAYA is open source under the Apache License 2.0. It includes other open-source
                    software; each part stays under its own license.
                </p>
                {host?.notices && <Notices read={host.notices} />}
                <p className="saya-help">Copyright © 2026 DataBook Studio</p>
            </Group>
        </SettingsPage>
    )
}

function Notices({ read }: { read: () => Promise<string> }) {
    const [open, setOpen] = useState(false)
    const [text, setText] = useState<string>()
    const [failed, setFailed] = useState(false)
    const toggle = () => {
        setOpen(!open)
        if (open || text !== undefined) return
        setFailed(false)
        read().then(setText, () => setFailed(true))
    }
    return (
        <>
            <div className="saya-actions">
                <button type="button" className="saya-btn" aria-expanded={open} onClick={toggle}>
                    Third-party notices
                </button>
            </div>
            {open && failed && <p className="saya-help">The notices could not be read.</p>}
            {open && text !== undefined && (
                <pre
                    className="saya-diagnostics saya-mono"
                    aria-label="Third-party notices text"
                    // A scrolled box has to take focus to be read with the keyboard.
                    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                    tabIndex={0}
                >
                    {text}
                </pre>
            )}
        </>
    )
}

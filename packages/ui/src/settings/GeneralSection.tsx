import { CommandsNote } from './CommandsNote'
import { Field, Toggle } from './fields'
import { ReachSettings, type ReachHost } from './ReachSettings'
import { TEXT_SIZES, type AppSettings, type ThemeChoice } from './settings-store'
import { machineWords } from '../utils/platform'

type Props = {
    settings: AppSettings
    onChange: (patch: Partial<AppSettings>) => void
    /** Absent when the host cannot show notifications. */
    canNotify: boolean
    /** Absent when the host cannot hold a power assertion. */
    canKeepAwake: boolean
    /** Absent when the host has no menu-bar icon. */
    canTray: boolean
    /** Absent when the host cannot read pull requests. */
    canCheckPrs: boolean
    /** Absent when the host has no system-wide shortcut or login entry. */
    reach?: ReachHost | undefined
}

const THEMES: readonly { value: ThemeChoice; label: string }[] = [
    { value: 'system', label: 'Follow the system' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
]

export function GeneralSection(props: Props) {
    const { settings, onChange, canNotify, canKeepAwake, canTray, canCheckPrs } = props
    const words = machineWords()
    return (
        <>
            <Field label="Theme">
                <select
                    value={settings.theme}
                    onChange={event => onChange({ theme: event.target.value as ThemeChoice })}
                >
                    {THEMES.map(t => (
                        <option key={t.value} value={t.value}>
                            {t.label}
                        </option>
                    ))}
                </select>
            </Field>
            <Field label="Text size">
                <select
                    value={settings.textSize}
                    onChange={event => onChange({ textSize: Number(event.target.value) })}
                >
                    {TEXT_SIZES.map(size => (
                        <option key={size} value={size}>
                            {size === 100 ? '100% (default)' : `${size}%`}
                        </option>
                    ))}
                </select>
            </Field>
            {canNotify && (
                <Toggle
                    label="Notifications"
                    hint="Tell me when a chat I am not looking at finishes or needs approval. The message never includes the chat's text."
                    checked={settings.notifications}
                    onChange={notifications => onChange({ notifications })}
                />
            )}
            {canKeepAwake && (
                <Toggle
                    label={`Keep the ${words.machine} awake while a chat runs`}
                    hint={`Stops the ${words.machine} going to sleep on its own while Saya is working. It lets go as soon as no chat is running.`}
                    checked={settings.keepAwake}
                    onChange={keepAwake => onChange({ keepAwake })}
                />
            )}
            {canTray && (
                <Toggle
                    label={`Show SAYA in the ${words.tray}`}
                    hint="An icon that shows whether a chat is running or needs you, with a menu to open SAYA, start a chat or stop the running ones."
                    checked={settings.menuBarIcon}
                    onChange={menuBarIcon => onChange({ menuBarIcon })}
                />
            )}
            {canCheckPrs && (
                <Toggle
                    label="Check pull requests on GitHub"
                    hint="While on, SAYA asks GitHub, through the GitHub CLI, for the pull request of the chat's branch: when a chat opens, when you return to the window and once a minute."
                    checked={settings.checkPullRequests}
                    onChange={checkPullRequests => onChange({ checkPullRequests })}
                />
            )}
            <Toggle
                label="Reopen the last chat on launch"
                checked={settings.restoreLastChat}
                onChange={restoreLastChat => onChange({ restoreLastChat })}
            />
            {props.reach && <ReachSettings host={props.reach} />}
            <CommandsNote />
        </>
    )
}

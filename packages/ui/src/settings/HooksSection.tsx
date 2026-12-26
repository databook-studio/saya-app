import type { HookEntry } from '@saya/acp-client'
import type { ChatPages } from './chat-pages'
import { SettingsPage } from './kit'

const SOURCE: Record<HookEntry['source'], string> = {
    user: 'Your settings',
    project: 'This project',
}

const EVENTS: Record<string, string> = {
    pre_tool_use: 'Before a tool runs',
    post_tool_use: 'After a tool runs',
    stop: 'When a turn ends',
    session_start: 'When a chat starts',
    session_end: 'When a chat ends',
    permission_request: 'When a tool asks permission',
}

/** The engine names events as the config file does; show them in words. */
function eventLabel(event: string): string {
    const known = EVENTS[event]
    if (known) return known
    const words = event.replace(/[_-]+/g, ' ').trim()
    return words === '' ? event : words.charAt(0).toUpperCase() + words.slice(1)
}

/** The hooks Saya will run for this chat, read-only: they are changed in Saya's configuration. */
export function HooksSection({ pages }: { pages: ChatPages }) {
    const hooks = pages.details?.hooks ?? []
    return (
        <SettingsPage
            title="Hooks"
            description="Commands SAYA runs around its own events. Change them in your configuration."
        >
            <ul className="saya-settings-rows" aria-label="Hooks">
                {hooks.map((hook, index) => {
                    const label = eventLabel(hook.event)
                    return (
                        <li
                            key={`${index}:${hook.event}:${hook.command}`}
                            className="saya-settings-row"
                            aria-label={hook.matcher ? `${label} ${hook.matcher}` : label}
                        >
                            <div className="saya-settings-row-main">
                                <span className="saya-label">{label}</span>
                                {hook.matcher && (
                                    <span className="saya-help">{`for ${hook.matcher}`}</span>
                                )}
                                <code className="saya-help saya-mono">{hook.command}</code>
                            </div>
                            <span className="saya-help">{SOURCE[hook.source]}</span>
                        </li>
                    )
                })}
            </ul>
        </SettingsPage>
    )
}

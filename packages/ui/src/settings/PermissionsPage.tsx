import { ShieldCheck } from 'lucide-react'
import type { SetupApiV2 } from '../setup/types'
import { BypassSetting } from './BypassSetting'
import type { ChatPages } from './chat-pages'
import { CommandsNote } from './CommandsNote'
import { EmptyState, SettingsPage } from './kit'
import { PermissionsSection } from './PermissionsSection'

type Props = {
    pages: ChatPages
    /** Present when the engine's setup can change the Bypass opt-in. */
    setup: { api: SetupApiV2; restart(): void } | undefined
}

/** The Bypass opt-in, then what the chat may already do without asking. */
export function PermissionsPage({ pages, setup }: Props) {
    return (
        <SettingsPage
            title="Permissions"
            description="What SAYA may do without asking. You give a permission only by answering an approval."
        >
            {setup && <BypassSetting {...setup} />}
            {pages.grants ? (
                <PermissionsSection pages={{ ...pages, grants: pages.grants }} />
            ) : (
                <EmptyState icon={ShieldCheck} title="No saved permissions to show.">
                    SAYA cannot list them here. It still asks before changing anything.
                </EmptyState>
            )}
            <CommandsNote />
        </SettingsPage>
    )
}

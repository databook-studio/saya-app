import type { McpServerRow } from '@saya/acp-client'
import { ConfirmDialog } from '../primitives'
import { keyStoreName } from '../providers/key-store'

/** What the list of servers can be asking. */
export type Asking = { remove: McpServerRow } | { keys: string[] } | { lend: string[] }

type Props = {
    asking: Asking | undefined
    onRemove(server: McpServerRow): void
    onForget(keys: string[]): void
    onCancel(): void
}

const signsIn = (server: McpServerRow) => server.kind === 'web' && server.signIn

/** Removing a server, and then, apart from it, the keys only it used. */
export function ServerDialogs({ asking, onRemove, onForget, onCancel }: Props) {
    if (asking && 'remove' in asking)
        return (
            <ConfirmDialog
                title={`Remove ${asking.remove.name}?`}
                description={`New chats will not have it. Chats that are open keep it until they are closed.${
                    signsIn(asking.remove) ? ' Its sign-in is forgotten.' : ''
                }`}
                confirmLabel="Remove"
                danger
                onConfirm={() => onRemove(asking.remove)}
                onCancel={onCancel}
            />
        )
    if (asking && 'keys' in asking)
        return (
            <ConfirmDialog
                title="Delete its stored keys too?"
                description={`Nothing else uses them. They are in ${keyStoreName()}.`}
                detail={asking.keys.join('\n')}
                confirmLabel="Delete"
                danger
                onConfirm={() => onForget(asking.keys)}
                onCancel={onCancel}
            />
        )
    return null
}

type LendProps = {
    asking: Asking | undefined
    name: string
    onLend(): void
    onCancel(): void
}

/** A key that is not the server's own is given only when the person means it. */
export function LendDialog({ asking, name, onLend, onCancel }: LendProps) {
    if (!asking || !('lend' in asking)) return null
    return (
        <ConfirmDialog
            title="Give this server a key that is not its own?"
            description={`${name} will be able to read it. The same key may be used for other things.`}
            detail={asking.lend.join('\n')}
            confirmLabel="Let it use the key"
            onConfirm={onLend}
            onCancel={onCancel}
        />
    )
}

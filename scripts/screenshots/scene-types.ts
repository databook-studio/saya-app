import type { ComponentProps } from 'react'
import type { ChatShell } from '../../packages/ui/src'
import type { Frame } from './frames'

export interface Chat {
    sessionId: string
    title: string
}

/** What a turn sent from the picture's chat does. It may stop where the app asks. */
export interface Turn {
    update(frame: Frame): void
    permission(params: Frame): void
}

export interface Scene {
    folder: string
    /** The chats in the sidebar, newest first; the first is the one that is open. */
    chats: Chat[]
    other?: { folder: string; chats: Chat[] }
    history: Frame[]
    mode?: string
    /** Sent once the shell is up. */
    prompt?: string
    turn?(turn: Turn): void
    /** Sent after the open chat has loaded: notices about its workers. */
    notices?: { method: string; params: Frame }[]
    /** Answers to the Saya requests this scene needs. */
    answers?: Record<string, unknown>
    host?: Partial<NonNullable<ComponentProps<typeof ChatShell>['host']>>
    pane?: 'changes'
    /** Saya requests that need their parameters; undefined falls back to `answers`. */
    handle?(method: string, params: Record<string, unknown>): unknown
}

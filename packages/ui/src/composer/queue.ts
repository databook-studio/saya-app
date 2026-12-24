import type { StopReason } from '@saya/acp-client'
import type { TurnState } from '../state/types'
import type { Attachment } from './attachments'
import type { TextAttachment } from './file-attach'

/** A message the user wrote while a turn ran. It goes out when the turn ends. */
export interface QueuedMessage {
    id: string
    text: string
    images: Attachment[]
    files: TextAttachment[]
    /** Workspace-relative paths of mentioned files. */
    mentions: string[]
    /** Long pasted texts that go after the message. */
    pastes: string[]
}

export const MAX_QUEUED = 10

/** What the queue needs to know about a chat's turn to decide when to send. */
export interface TurnSnap {
    id: string
    status: TurnState['status']
    /** Counts failed prompts: it changes when the turn that just ended failed. */
    failedSeq: number
    stop: StopReason | undefined
}

/** True when a turn in this chat just ended on its own: not failed, not stopped by the user. */
export function shouldAutoSend(was: TurnSnap | undefined, now: TurnSnap): boolean {
    if (!was || was.id !== now.id) return false
    if (was.status === 'idle' || now.status !== 'idle') return false
    if (now.failedSeq !== was.failedSeq) return false
    return now.stop !== 'cancelled'
}

/** How often a message the engine refused as busy is offered again. */
export const BUSY_RETRY_MS = 1500

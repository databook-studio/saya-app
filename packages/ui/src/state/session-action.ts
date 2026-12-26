import type {
    ConfigOption,
    DocumentRead,
    PhaseModels,
    SessionDetails,
    SessionModes,
    SessionUpdate,
    SpendingStop,
    StopGuard,
    StopReason,
    TurnUsage,
    WorkspaceAccess,
} from '@saya/acp-client'
import type { MessageDocument } from './message-documents'
import type { SentParts } from './sent-parts'
import type { TurnReason } from './turn-error'
import type { UnreadKind } from './types'

/** Everything that changes one chat's view. */
export type SessionAction =
    | { type: 'update'; update: SessionUpdate }
    | {
          type: 'opened'
          cwd: string
          modes: SessionModes | undefined
          configOptions: ConfigOption[]
          readOnly?: { parentSessionId: string | undefined }
          workspace?: WorkspaceAccess
      }
    | { type: 'replay_started' }
    | { type: 'loaded' }
    | { type: 'load_failed'; message: string }
    | {
          type: 'prompt_sent'
          text: string
          images?: string[]
          pictures?: string[]
          documents?: MessageDocument[]
          parts?: SentParts
      }
    | {
          type: 'prompt_done'
          stopReason: StopReason
          stopped?: StopGuard
          /** The spending limit it stopped at. */
          spending?: SpendingStop
          usage?: TurnUsage
          messageId?: string
          documents?: DocumentRead[]
      }
    | { type: 'plan_approved' }
    | { type: 'details'; details: SessionDetails }
    | { type: 'phases'; phases: PhaseModels }
    | {
          type: 'prompt_failed'
          /** Refused for what it carries: the whole message goes back to its box. */
          handBack?: boolean
          /** The same message would be refused again. */
          hopeless?: boolean
          text: string
          message: string
          reason?: TurnReason | undefined
          messageId?: string | undefined
      }
    | { type: 'prompt_busy'; text: string }
    | { type: 'review_started' }
    | { type: 'review_stopped' }
    | { type: 'cancel_requested' }
    | { type: 'unread'; kind: UnreadKind }
    | { type: 'seen' }
    | { type: 'settings_pending'; pending: boolean }
    | { type: 'notice'; level: 'info' | 'error'; text: string }

import type { AttachLimits } from '../composer/file-attach'
import type { TurnReason } from './turn-error'
import type {
    HelperFacts,
    AvailableCommand,
    ConfigOption,
    PhaseModels,
    PlanEntry,
    SessionModes,
    SessionDetails,
    RewindScope,
    SessionSummary,
    StopReason,
    ToolContent,
    ToolKind,
    ToolLocation,
    ToolStatus,
    WorkspaceAccess,
    ReplayedStep,
    SavedLine,
    DocumentLimits,
    SpendingStop,
} from '@saya/acp-client'
import type { MessageDocument } from './message-documents'
import type { SentParts } from './sent-parts'
import type { ServerNews } from './server-news'
import type { TurnLog } from './turn-log'
import type { ChildMap } from './children'
import type { TalkMap } from './team-talk'
import type { SpendingNotes } from '../spending/notes'
import type { UsageTotals } from './totals'

export type TranscriptItem =
    | {
          kind: 'user'
          id: string
          text: string
          origin: 'local' | 'engine'
          /** Names of images sent with a local prompt (the data itself is not kept). */
          images?: string[]
          /** Those images as data URLs, kept while the app runs so a saved copy can show them. */
          pictures?: string[]
          /** Documents sent with a local prompt; their bytes are not kept. */
          documents?: MessageDocument[]
          /** What it was sent with, held for another try. */
          parts?: SentParts
          /** The turn this message belongs to (`msg-<n>`), once the engine has named it. */
          messageId?: string
      }
    | { kind: 'agent'; id: string; text: string; messageId?: string }
    | { kind: 'thought'; id: string; text: string }
    | { kind: 'tool'; id: string; toolCallId: string }
    | {
          /** Something the person did by a button, not words they typed. */
          kind: 'action'
          id: string
          text: string
          messageId?: string
      }
    | {
          kind: 'notice'
          id: string
          level: 'info' | 'error'
          text: string
          /** Why the turn failed, when the engine said. */
          reason?: TurnReason
          /** The turn paused and can be carried on. */
          resume?: boolean
          /** A spending limit paused it: which one, or `unknown` in a chat read back. */
          limit?: SpendingStop | 'unknown'
      }

/** One tool call as the engine reported it, merged across its updates. Keyed by id. */
export interface ToolCallView {
    id: string
    title: string
    /** A step of a reopened chat: not something this run did. */
    replayed?: ReplayedStep
    /** The line a `remember` call saved, when the engine names it. */
    saved?: SavedLine
    /** The person said no to it: it did not run, and nothing went wrong. */
    rejected?: true
    /** The tool's name, for the calls the engine titles with nothing else. */
    name?: string
    kind: ToolKind
    status: ToolStatus
    content: ToolContent[]
    locations: ToolLocation[]
    rawInput?: unknown
    rawOutput?: unknown
}

/** A finished turn nobody has looked at yet. */
export type UnreadKind = 'done' | 'failed' | 'stopped'

export type TurnState = { status: 'idle' } | { status: 'running' } | { status: 'cancelling' }

export interface UsageView {
    used: number
    size: number
}

/** The derived, rebuildable view of one session. The engine owns the truth. */
export interface SessionView {
    sessionId: string
    cwd: string
    items: TranscriptItem[]
    tools: Record<string, ToolCallView>
    plan: PlanEntry[]
    /** The last piece of reply text, kept to lift out a pause the engine wrote into it. */
    lastSaid?: string
    usage: UsageView | undefined
    /** The title the engine sent after the first answered prompt (a rename here wins over it). */
    title?: string
    /** Summed `turnUsage` of the turns run here (history from the engine carries none). */
    totals?: UsageTotals
    /** What the engine says the session loaded (`_saya/sessionDetails`), when it offers it. */
    details?: SessionDetails
    /** What became of slow MCP servers; goes with the next message. */
    serverNews?: ServerNews
    /** The model each phase uses here (`_saya/session/phaseModels`), when the engine offers it. */
    phases?: PhaseModels
    /** The engine is trying a provider call again; shown beside "Working", never as a row. */
    retry?: string
    /** The chat is being read from the engine, or could not be. Nothing is sent meanwhile. */
    load?: { status: 'loading' } | { status: 'failed'; message: string }
    /** Set when the engine opened this chat as a helper's record: nothing can be sent to it. */
    readOnly?: { parentSessionId: string | undefined; helper?: HelperFacts }
    /** What the chat can do in its folder, as last said; absent is unknown. */
    workspace?: WorkspaceAccess
    commands: AvailableCommand[]
    modes: SessionModes | undefined
    configOptions: ConfigOption[]
    turn: TurnState
    /** True while a mode or option change waits for the engine to confirm it. */
    settingsPending: boolean
    lastStopReason: StopReason | undefined
    /** How the last turn ended while the user was in another chat. Cleared when they open it. */
    unread: UnreadKind | undefined
    /** Set when a prompt failed so the composer can give the draft back. */
    failedPrompt:
        | {
              text: string
              seq: number
              handBack?: boolean
              /** The same message would be refused again. */
              hopeless?: boolean
          }
        | undefined
    /** Set when the engine refused a prompt because it runs a turn the app did not start. */
    busy?: { text: string; seq: number; active: boolean }
    seq: number
    /** Timing of live turns and thinking blocks (see turn-log.ts). */
    turnLog?: TurnLog
}

export type EngineState =
    | { state: 'starting' }
    | { state: 'ready'; name: string; version: string | undefined; protocol?: number | undefined }
    | { state: 'crashed'; message: string }
    | {
          state: 'incompatible'
          message: string
          engineProtocol: number
          supported: { min: number; max: number }
          engineVersion: string | undefined
      }
    | { state: 'missing_key'; message: string }
    | { state: 'error'; message: string }

export type SessionListState =
    | { status: 'idle' }
    | { status: 'loading' }
    | {
          status: 'ready'
          items: SessionSummary[]
          /** Where older chats start; absent: these are all of them. */
          nextCursor?: string
          /** Older pages were read, so a fresh first page is added to them. */
          deeper?: boolean
      }
    | { status: 'error'; message: string }

/**
 * What the person chose before a new chat's first message. Held here, not sent: the session is
 * created on the first send, then these are applied in the order profile, model, effort, mode.
 */
export interface DraftSettings {
    profile?: string | undefined
    model?: string | undefined
    effort?: string | undefined
    mode?: string | undefined
}

export interface StoreState {
    engine: EngineState
    workspace: string
    sessions: Record<string, SessionView>
    activeId: string | undefined
    list: SessionListState
    /** The repository an empty chat will make its worktree from on the first send. */
    worktreeFor: string | undefined
    /** Where chats without a folder are kept; empty where the shell has none, unset until known. */
    chatsRoot?: string
    /** Folders of chats without one whose files are gone: those chats can only be read. */
    gone?: Readonly<Record<string, true>>
    /** A word on something that was done, such as a copy of files. */
    note?: string | undefined
    /** Counts the times files were put back, so that what lists them reads them again. */
    filesPutBack?: number
    /** A session is being opened for the first send. */
    opening: boolean
    /** The last new chat could not be created: it can be tried again. */
    openFailed?: boolean
    /** What the last failure was, in the app's words, for a problem report. */
    lastError?: string
    /** What the engine advertised; a missing one hides the feature. */
    features: EngineFeatures
    /** The workers the model started, by chat id, as the engine announced them. */
    children: ChildMap
    /** What each chat's team said (engine version 2), by chat id. */
    talk: TalkMap
    /** What the engine said about spending, by chat id. */
    spending?: SpendingNotes
    /** A failure of an action that is not part of a transcript (open, load, close). */
    notice: string | undefined
    /** The settings chosen for the chat that has no session yet. */
    draft: DraftSettings
    /** The modes the engine advertised when it last opened a chat, for a draft's mode list. */
    knownModes: SessionModes | undefined
}

export interface EngineFeatures {
    list: boolean
    load: boolean
    close: boolean
    /** A saved chat can be deleted for good. */
    delete?: true
    /** The model accepts image blocks in a prompt. */
    image: boolean
    /** Text files can ride a prompt as context, within these limits. */
    attach?: AttachLimits
    /** Documents can ride a prompt; the engine reads their text. */
    documents?: DocumentLimits
    /** `_saya/forkSession` is advertised (and a fork can be opened and read back). */
    fork?: true
    /** The scopes `_saya/rewind` is advertised for (and a rewound chat can be reloaded). */
    rewind?: readonly RewindScope[]
    /** The engine's name for the state before the first message, when it rewinds there. */
    rewindFirst?: string
    /** The user opted in to bypass: the engine may list its dangerous mode. */
    bypass?: true
    /** Background jobs: list, output, stop. */
    jobs: boolean
    /** Per-chat MCP server switches. */
    mcp: boolean
    /** Listing and removing permission rules. */
    grants: boolean
    /** Listing and forgetting remembered preferences (rides on session details). */
    memory: boolean
    /** Your standing instructions can be read and replaced. */
    instructions: boolean
    /** The chat's skills can be listed (`_saya/skills/list`). */
    skills: boolean
    /** Saved chats can be searched (`_saya/sessions/search`). */
    search: boolean
    /** Model profiles and per-phase models (`_meta.saya.phaseModels`). */
    phaseModels?: true
    /** A review model, fallback models and escalation (`phaseModels` version 2). */
    reviewEscalate?: true
    /** What was spent, limits and prices (`_saya/spending/get`). */
    spending?: true
    /** Background workers (version 1: cards from announcements; 2: list, messages, controls). */
    team?: { version: number; maxMessageBytes: number }
}

/** An image the user attached to a prompt: base64 data without a `data:` prefix. */
export interface ImageAttachment {
    name: string
    mimeType: string
    data: string
}

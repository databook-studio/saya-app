import './theme/index.css'

export { ChatShell } from './components/ChatShell'
export { systemOf, type System } from './utils/platform'
export type { ChatShellProps } from './components/ChatShell'
export type { ChatHost, TrayAction, TrayHost, TrayState } from './components/types'
export type { ReachHost, ReachStatus } from './settings/ReachSettings'
export type {
    FileContent,
    FileEntry,
    FileListing,
    FilesHost,
    GitChange,
    GitCommit,
    GitHost,
    GitWriteHost,
    PreviewArea,
    PreviewHost,
    TerminalHost,
} from './panel/host-types'

export type { PrChecks, PrStatus, ShipHost } from './ship'
export type { ChatFolderHost, SavedFiles } from './state/chat-folders'
export type { WorktreeHost, WorktreeInfo } from './state/worktrees'
export { EngineStatus } from './components/EngineStatus'
export { Composer, ModelModePicker } from './composer'
export { PlanPanel, RightPanel } from './panel'
export { parsePreviewUrl } from './panel/preview-url'
export type {
    AboutHost,
    AppFacts,
    AppSettings,
    EngineDiagnostics,
    EngineHost,
    ThemeChoice,
} from './settings'
export { modelRemindersWanted, shortTitlesWanted } from './settings'
export type { RemindersHost, ReminderListing, ReminderView, ReminderWish } from './reminders/types'
export { SetupFlow, SetupGate } from './setup'
export type { GatePhase, ProviderKeys, SetupApi, SetupFlowProps } from './setup'
export { UsageMeter } from './popover'
export { Sidebar } from './sidebar'
export { ApprovalCard } from './transcript/ApprovalCard'
export { DiffView } from './transcript/DiffView'
export { Markdown } from './transcript/Markdown'
export { ToolCallCard } from './transcript/ToolCallCard'
export { Transcript } from './transcript/Transcript'
export type { PaneId } from './frame'

export { ApprovalBroker } from './state/approvals'
export type { PendingApproval } from './state/approvals'
export { createChatClient } from './state/questions'
export { MAX_PROMPT_BYTES } from './state/limits'
export type { ChatMeta, ChatMetaMap } from './state/meta-store'
export type { ShellMemory } from './state/memory-store'
export type { SavedDrafts } from './state/draft-book'
export type { Persistence } from './state/persisted'
export { isBypassMode, selectableModes } from './state/modes'
export { sessionReducer } from './state/reducer'
export type { SessionAction } from './state/reducer'
export { emptySession } from './state/session-view'
export { SayaStore } from './state/store'
export { storeFor, useApprovals, useSayaClient, useSession, useStoreState } from './state/hooks'
export type {
    EngineState,
    ImageAttachment,
    SessionListState,
    SessionView,
    StoreState,
    ToolCallView,
    TranscriptItem,
    TurnState,
    UsageView,
} from './state/types'
export type { UpdateCheck, UpdateOffer, UpdatesHost } from './updates/types'

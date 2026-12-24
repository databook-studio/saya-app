import {
    Activity,
    Cog,
    FileDiff,
    FolderTree,
    Globe,
    ListChecks,
    SquareTerminal,
    type LucideIcon,
} from 'lucide-react'
import { KEYS, type PaneId } from '../frame'

export const PANE_META: Record<PaneId, { title: string; Icon: LucideIcon; shortcut: string }> = {
    changes: { title: 'Changes', Icon: FileDiff, shortcut: KEYS.changes },
    tasks: { title: 'Tasks', Icon: ListChecks, shortcut: KEYS.tasks },
    activity: { title: 'Activity', Icon: Activity, shortcut: KEYS.activity },
    jobs: { title: 'Jobs', Icon: Cog, shortcut: KEYS.jobs },
    files: { title: 'Files', Icon: FolderTree, shortcut: KEYS.files },
    terminal: { title: 'Terminal', Icon: SquareTerminal, shortcut: KEYS.terminal },
    preview: { title: 'Preview', Icon: Globe, shortcut: KEYS.preview },
}

export const PANE_ORDER: readonly PaneId[] = [
    'changes',
    'tasks',
    'activity',
    'jobs',
    'files',
    'terminal',
    'preview',
]

/** Panes that need a host member; without it the launcher hides the row. */
export function availablePanes(
    host:
        | {
              files?: unknown
              /** The chat's job calls; present only when the engine offers jobs. */
              jobs?: unknown
              terminal?: unknown
              preview?: unknown
          }
        | undefined
): PaneId[] {
    return PANE_ORDER.filter(
        id =>
            (id !== 'jobs' || host?.jobs) &&
            (id !== 'files' || host?.files) &&
            (id !== 'terminal' || host?.terminal) &&
            (id !== 'preview' || host?.preview)
    )
}

import { systemOf, type ChatHost } from '@saya/ui'
import { invoke } from '@tauri-apps/api/core'
import { openUrl } from '@tauri-apps/plugin-opener'
import {
    pickWorkspace,
    files,
    git,
    gitBranch,
    instructionFiles,
    openEngineFile,
    openInEditor,
    revealPath,
    searchFiles,
    ship,
    terminal,
    worktrees,
} from './workspace'
import { onFilesDropped, resolveDropped } from './drop'
import { preview } from './preview'

/** Native folder chooser, shown by the shell. Returns null when the user cancels. */
export function pickFolder(): Promise<string | null> {
    return pickWorkspace()
}

/** Only absolute https URLs leave the app, and only through the opener plugin. */
export function isOpenableUrl(value: string): boolean {
    try {
        return new URL(value).protocol === 'https:'
    } catch {
        return false
    }
}

const keepAwake = (on: boolean) => void invoke('keep_awake', { active: on }).catch(() => undefined)

export function createHost(): ChatHost {
    return {
        openExternal(url) {
            if (!isOpenableUrl(url)) return
            void openUrl(url).catch(error => console.error('could not open the link', error))
        },
        pickWorkspace: pickFolder,
        pickProgram: () => invoke<string | null>('pick_program'),
        onFilesDropped,
        resolveDropped,
        // Only the Mac shell can hold the assertion: elsewhere there is no switch to show.
        ...(systemOf() === 'mac' ? { keepAwake } : {}),
        exportText: (name, text) => invoke('export_markdown', { name, text }),
        exportCsv: (name, text) => invoke('export_csv', { name, text }),
        exportPicture: (name, bytes) => invoke('export_picture', { name, data: Array.from(bytes) }),
        printPage: () => invoke('print_window'),
        revealPath,
        gitBranch,
        instructionFiles,
        openEngineFile,
        openInEditor,
        searchFiles,
        files,
        git,
        worktrees,
        ship,
        terminal,
        preview,
    }
}

import { ChevronDown, Folder } from 'lucide-react'
import { Menu, type MenuItem } from '../primitives'
import { baseName } from '../utils/format'
import type { Place } from './PlaceControls'

type Props = {
    folder: string
    /** The folders the sidebar lists to come back to. */
    recent: readonly string[]
    /** The chat has a session: its folder is fixed. */
    started: boolean
    /** Start the new chat in this folder. */
    onFolder: (folder: string) => void
    /** Absent: the host cannot choose a folder, so the item is not shown. */
    onChoose?: (() => void) | undefined
    /** Start the new chat without a folder. */
    onNone?: (() => void) | undefined
    /** This chat has no folder: its chip offers its files instead. */
    noFolder?: boolean
    files?: Place['files']
}

/**
 * The folder a chat works in. Before the first message it is a menu of recent folders and
 * "Choose folder…"; once the chat has a session it only names the folder.
 */
export function FolderMenu(props: Props) {
    const { folder, recent, started, onFolder, onChoose, onNone, noFolder, files } = props
    const name = noFolder ? 'No folder' : baseName(folder) || folder
    const show = files?.onShow
    const own: MenuItem[] =
        noFolder && started && files
            ? [
                  ...(show ? [{ label: 'Show files', onSelect: () => show(folder) }] : []),
                  { label: 'Save files to a folder…', onSelect: () => files.onSave(folder) },
              ]
            : []
    if (started && own.length === 0)
        return (
            <span
                className="saya-picker-button"
                data-readonly="true"
                title="A chat stays in its folder"
            >
                <Folder size={13} aria-hidden="true" />
                <span>{name}</span>
            </span>
        )
    const choices: MenuItem[] = [
        ...(onNone ? [{ label: 'No folder', takesFocus: true, onSelect: onNone }] : []),
        ...recent.map(path => ({
            label: baseName(path) || path,
            hint: path,
            disabled: path === folder,
            takesFocus: true,
            onSelect: () => onFolder(path),
        })),
        ...(onChoose ? [{ label: 'Choose folder…', onSelect: onChoose }] : []),
    ]
    const items = started ? own : choices
    return (
        <Menu
            side="top"
            items={items}
            trigger={
                <button
                    type="button"
                    className="saya-picker-button"
                    aria-label={`Folder: ${name}`}
                    title={noFolder ? 'This chat’s files are kept by the app' : folder}
                >
                    <Folder size={13} aria-hidden="true" />
                    <span>{name}</span>
                    <ChevronDown size={12} aria-hidden="true" />
                </button>
            }
        />
    )
}

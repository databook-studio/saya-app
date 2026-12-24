import { ChevronDown, Folder } from 'lucide-react'
import { Menu, type MenuItem } from '../primitives'
import { baseName } from '../utils/format'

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
}

/**
 * The folder a chat works in. Before the first message it is a menu of recent folders and
 * "Choose folder…"; once the chat has a session it only names the folder.
 */
export function FolderMenu({ folder, recent, started, onFolder, onChoose }: Props) {
    const name = baseName(folder) || folder
    if (started)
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
    const items: MenuItem[] = [
        ...recent.map(path => ({
            label: baseName(path) || path,
            hint: path,
            disabled: path === folder,
            onSelect: () => onFolder(path),
        })),
        ...(onChoose ? [{ label: 'Choose folder…', onSelect: onChoose }] : []),
    ]
    return (
        <Menu
            side="top"
            items={items}
            trigger={
                <button
                    type="button"
                    className="saya-picker-button"
                    aria-label={`Folder: ${name}`}
                    title={folder}
                >
                    <Folder size={13} aria-hidden="true" />
                    <span>{name}</span>
                    <ChevronDown size={12} aria-hidden="true" />
                </button>
            }
        />
    )
}

import { Plus } from 'lucide-react'
import { useRef } from 'react'
import { IconButton, Menu, type MenuItem } from '../primitives'

type Props = {
    disabled: boolean
    /** The model or the engine takes attachments; without that the menu does not offer them. */
    canAttach: boolean
    onFiles: (files: File[]) => void
    onSlash: () => void
}

/** The "+" menu: attach files (images too, when the model takes them) or start a slash command. */
export function AttachMenu({ disabled, canAttach, onFiles, onSlash }: Props) {
    const input = useRef<HTMLInputElement>(null)
    // The chat may change while the file dialog is open: the files go to the one that asked.
    const asked = useRef<Props['onFiles']>(undefined)
    const items: MenuItem[] = [
        ...(canAttach
            ? [
                  {
                      label: 'Attach files',
                      onSelect: () => {
                          asked.current = onFiles
                          input.current?.click()
                      },
                  },
              ]
            : []),
        { label: 'Slash commands', onSelect: onSlash },
    ]
    return (
        <>
            <Menu
                side="top"
                trigger={<IconButton label="Add" icon={Plus} disabled={disabled} />}
                items={items}
            />
            <input
                ref={input}
                type="file"
                hidden
                multiple
                aria-label="Choose files"
                onChange={event => {
                    const take = asked.current ?? onFiles
                    asked.current = undefined
                    take(Array.from(event.target.files ?? []))
                    event.target.value = ''
                }}
            />
        </>
    )
}

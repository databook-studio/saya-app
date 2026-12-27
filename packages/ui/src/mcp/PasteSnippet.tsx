import { useRef, useState } from 'react'
import { Disclosure } from '../settings/kit'
import { parseSnippet, type Snippet } from './snippet'

type Read = Exclude<Snippet, { error: string }>

/** Fills the form from a description copied from a server's instructions. It saves nothing. */
export function PasteSnippet({ onFill }: { onFill(read: Read): void }) {
    const area = useRef<HTMLTextAreaElement>(null)
    const [note, setNote] = useState<string>()
    const fill = () => {
        const read = parseSnippet(area.current?.value ?? '')
        if ('error' in read) return setNote(read.error)
        // It may hold keys: the box is emptied as soon as the form has what it needs.
        if (area.current) area.current.value = ''
        const filled =
            read.others > 0
                ? 'The form is filled with the first server. Add the others one at a time.'
                : 'The form is filled. Check it below.'
        setNote(read.left ? `${filled} ${read.left}` : filled)
        onFill(read)
    }
    return (
        <Disclosure label="Paste a description instead">
            <div className="saya-setup-field saya-mcp-paste">
                <label htmlFor="saya-mcp-paste">
                    The JSON from the server’s instructions, with command or url
                </label>
                <textarea
                    id="saya-mcp-paste"
                    ref={area}
                    className="saya-input"
                    rows={6}
                    spellCheck={false}
                />
                <div className="saya-actions">
                    <button type="button" className="saya-btn" onClick={fill}>
                        Fill the form
                    </button>
                </div>
                {note && (
                    <p className="saya-help" role="status">
                        {note}
                    </p>
                )}
            </div>
        </Disclosure>
    )
}

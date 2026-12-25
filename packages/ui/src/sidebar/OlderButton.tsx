import { useEffect, useRef, useState } from 'react'

type Props = { more: boolean; reading: boolean; onShow: () => void }

/**
 * "Show older chats". It stays where it is while a page is read, and when the last one has
 * come, says so in its place and keeps the focus it had.
 */
export function OlderButton({ more, reading, onShow }: Props) {
    const [used, setUsed] = useState(false)
    const end = useRef<HTMLParagraphElement>(null)
    useEffect(() => {
        if (!more && used && document.activeElement === document.body) end.current?.focus()
    }, [more, used])
    if (!more)
        return used ? (
            <p ref={end} tabIndex={-1} className="saya-empty" role="status">
                All chats are shown.
            </p>
        ) : null
    return (
        <button
            type="button"
            className="saya-nav-row"
            aria-disabled={reading || undefined}
            onClick={() => {
                setUsed(true)
                onShow()
            }}
        >
            {reading ? 'Reading older chats…' : 'Show older chats'}
        </button>
    )
}

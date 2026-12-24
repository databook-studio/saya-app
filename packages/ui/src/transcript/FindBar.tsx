import { keyLabel } from '../utils/platform'
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { IconButton } from '../primitives'
import { MAX_MATCHES } from './find-text'
import { useFind } from './useFind'

/** A request to find: its number, or its number with the words to look for. */
export type FindSignal = number | { seq: number; query: string }

type Props = {
    container: RefObject<HTMLElement | null>
    /** Changes each time the user asks to find; 0 or absent means they have not. */
    signal: FindSignal | undefined
}

/** The find bar of one conversation: shown from a request to find until it is closed. */
export function Find({ container, signal = 0 }: Props) {
    const [closed, setClosed] = useState(0)
    const seq = typeof signal === 'number' ? signal : signal.seq
    if (seq <= closed) return null
    const words = typeof signal === 'number' ? undefined : signal.query
    return (
        <FindBar container={container} signal={seq} words={words} onClose={() => setClosed(seq)} />
    )
}

type BarProps = {
    container: Props['container']
    signal: number
    words: string | undefined
    onClose: () => void
}

function FindBar({ container, signal, words, onClose }: BarProps) {
    const [query, setQuery] = useState(words ?? '')
    const [asked, setAsked] = useState(signal)
    // A new request with words replaces what is typed.
    if (asked !== signal) {
        setAsked(signal)
        if (words !== undefined) setQuery(words)
    }
    const input = useRef<HTMLInputElement>(null)
    const before = useRef<Element | null>(null)
    const { at, total, step } = useFind(container, query)

    useEffect(() => {
        if (document.activeElement !== input.current) before.current = document.activeElement
        input.current?.focus()
        input.current?.select()
    }, [signal])

    const close = () => {
        onClose()
        if (before.current instanceof HTMLElement && before.current.isConnected)
            before.current.focus()
    }
    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            close()
        } else if (event.key === 'Enter' && event.target === input.current) {
            event.preventDefault()
            step(event.shiftKey ? -1 : 1)
        }
    }
    const limit = total >= MAX_MATCHES ? `${total}+` : String(total)
    const status = !query ? '' : total ? `${at + 1} of ${limit}` : 'No matches'

    return (
        // Keys bubble here from the input and the buttons; the bar itself takes no focus.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
        <form
            className="saya-find"
            role="search"
            onKeyDown={onKeyDown}
            onSubmit={event => event.preventDefault()}
        >
            <input
                ref={input}
                type="search"
                className="saya-find-input"
                aria-label="Find in chat"
                placeholder="Find in chat"
                value={query}
                onChange={event => setQuery(event.target.value)}
            />
            <span className="saya-find-count" role="status" data-testid="find-count">
                {status}
            </span>
            <IconButton
                label="Previous match"
                shortcut={keyLabel('⇧Enter')}
                icon={ChevronUp}
                size={14}
                disabled={total === 0}
                onClick={() => step(-1)}
            />
            <IconButton
                label="Next match"
                shortcut="Enter"
                icon={ChevronDown}
                size={14}
                disabled={total === 0}
                onClick={() => step(1)}
            />
            <IconButton label="Close find" icon={X} size={14} onClick={close} />
        </form>
    )
}

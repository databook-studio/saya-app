import { plainError } from '../state/plain-error'
import { ArrowLeft, ArrowRight, RotateCw } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { IconButton } from '../primitives'
import { areaOf, usePreviewView } from './usePreviewView'
import { useOverlayOpen } from './useOverlayOpen'
import type { PreviewHost } from './host-types'
import { parsePreviewUrl } from './preview-url'

type Props = {
    host: PreviewHost
    /** False while the panel is hidden: the page steps aside. */
    visible: boolean
}

const REFUSED_LINK = (host: string) =>
    `Blocked a link to ${host || 'another site'}. The preview stays on this computer.`

/** An address bar and a page of the user's own dev server. Nothing here can reach another site. */
export function PreviewPane({ host, visible }: Props) {
    const view = useRef<HTMLDivElement>(null)
    const [text, setText] = useState('')
    const [loaded, setLoaded] = useState(false)
    const [message, setMessage] = useState<string | null>(null)
    const [current, setCurrent] = useState<string | null>(null)
    const overlay = useOverlayOpen()

    useEffect(() => {
        const offs = [
            host.onNavigated(url => {
                setCurrent(url)
                setText(url)
                setMessage(null)
            }),
            host.onBlocked(name => setMessage(REFUSED_LINK(name))),
        ]
        return () => offs.forEach(off => off())
    }, [host])
    usePreviewView(host, view, visible && !overlay, loaded)

    const go = (event: FormEvent) => {
        event.preventDefault()
        const parsed = parsePreviewUrl(text)
        if (!parsed.ok) return setMessage(parsed.message)
        const element = view.current
        if (!element) return
        setMessage(null)
        setText(parsed.url)
        host.show(parsed.url, areaOf(element)).then(
            () => {
                setLoaded(true)
                setCurrent(parsed.url)
            },
            (error: unknown) => setMessage(readable(error))
        )
    }
    const step = (action: 'back' | 'forward' | 'reload') => () => host.step(action)

    return (
        <div className="saya-preview">
            <form className="saya-preview-bar" onSubmit={go}>
                <IconButton
                    label="Back"
                    icon={ArrowLeft}
                    disabled={!loaded}
                    onClick={step('back')}
                />
                <IconButton
                    label="Forward"
                    icon={ArrowRight}
                    disabled={!loaded}
                    onClick={step('forward')}
                />
                <IconButton
                    label="Reload"
                    icon={RotateCw}
                    disabled={!loaded}
                    onClick={step('reload')}
                />
                <input
                    className="saya-preview-url"
                    type="text"
                    aria-label="Address"
                    placeholder="localhost:3000"
                    spellCheck={false}
                    autoCapitalize="off"
                    autoCorrect="off"
                    value={text}
                    onChange={event => setText(event.target.value)}
                />
            </form>
            {message && (
                <p className="saya-preview-note" role="alert">
                    {message}
                </p>
            )}
            <div ref={view} className="saya-preview-view" data-native={host.native || undefined}>
                {!host.native && (
                    <p className="saya-empty">
                        {current ? `The page at ${current} appears here.` : 'No page open.'}
                    </p>
                )}
                {host.native && !loaded && (
                    <p className="saya-empty">Enter the address of a local dev server.</p>
                )}
            </div>
        </div>
    )
}

function readable(error: unknown): string {
    if (error instanceof Error && error.message) return plainError(error)!
    if (typeof error === 'object' && error !== null && 'message' in error) {
        const { message } = error as { message: unknown }
        if (typeof message === 'string' && message) return message
    }
    return 'The preview could not open that.'
}

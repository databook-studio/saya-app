import { systemOf } from '../utils/platform'
import { browserOwns } from './terminal-keys'
import { useContext, useEffect, useRef } from 'react'
import { TextScaleContext } from '../primitives/text-scale'
import type { TerminalHost } from './host-types'
import type { TerminalSessions } from './terminal-sessions'
import { xtermOptions } from './xterm-theme'

type Props = {
    id: string
    host: TerminalHost
    sessions: TerminalSessions
    hidden: boolean
}

/** One xterm.js instance bound to one PTY id. Loaded on first use to keep the start light. */
export function XtermView({ id, host, sessions, hidden }: Props) {
    const box = useRef<HTMLDivElement>(null)
    const scale = useContext(TextScaleContext)
    const latest = useRef(scale)
    const resize = useRef<(scale: number) => void>(undefined)
    useEffect(() => {
        latest.current = scale
        resize.current?.(scale)
    }, [scale])
    useEffect(() => {
        const element = box.current
        if (!element) return
        let disposed = false
        let cleanup = () => {}
        void Promise.all([
            import('@xterm/xterm'),
            import('@xterm/addon-fit'),
            import('@xterm/xterm/css/xterm.css'),
        ]).then(([{ Terminal }, { FitAddon }]) => {
            if (disposed) return
            const term = new Terminal(xtermOptions(latest.current))
            const fit = new FitAddon()
            term.loadAddon(fit)
            term.open(element)
            const system = systemOf()
            term.attachCustomKeyEventHandler(event => {
                const owned = browserOwns(event, term.hasSelection(), system)
                // Once copied, the next Ctrl+C is the interrupt again.
                if (owned && event.code === 'KeyC') setTimeout(() => term.clearSelection())
                return !owned
            })
            const input = term.onData(data => host.write(id, data))
            const size = term.onResize(({ cols, rows }) => host.resize(id, cols, rows))
            const detach = sessions.attach(id, data => term.write(data))
            const refit = () => {
                if (element.clientWidth > 0 && element.clientHeight > 0) fit.fit()
            }
            const observer = new ResizeObserver(refit)
            observer.observe(element)
            refit()
            resize.current = next => {
                term.options.fontSize = xtermOptions(next).fontSize
                refit()
            }
            cleanup = () => {
                resize.current = undefined
                observer.disconnect()
                detach()
                input.dispose()
                size.dispose()
                term.dispose()
            }
        })
        return () => {
            disposed = true
            cleanup()
        }
    }, [id, host, sessions])
    return (
        <div ref={box} className="saya-xterm" hidden={hidden} role="region" aria-label="Terminal" />
    )
}

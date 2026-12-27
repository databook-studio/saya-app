import { useEffect, useEffectEvent, useRef, useSyncExternalStore } from 'react'
import type { McpServerRow } from '@saya/acp-client'
import { StatusText } from '../settings/kit'
import { signInsOf, type SignInStep } from './sign-ins'
import type { McpConfig } from './types'

type Props = {
    api: McpConfig
    server: McpServerRow
    /** Signed in or out: the list says something else now. */
    onChanged(): Promise<unknown>
    /** It was just saved: signing in is the next thing to do. */
    lead?: boolean
}

/** One server's sign-in: how it stands, and the one thing to do about it. */
export function SignIn({ api, server, onChanged, lead = false }: Props) {
    const state = server.signInState
    // The engine signs in only to the person's own servers.
    if (!api.signIn || !state || state === 'not-used' || server.layer === 'project') return null
    return <Shown api={api} means={api.signIn} server={server} onChanged={onChanged} lead={lead} />
}

const minutes = (seconds: number) => {
    const n = Math.max(1, Math.round(seconds / 60))
    return `${n} ${n === 1 ? 'minute' : 'minutes'}`
}

const NOTES: Partial<Record<SignInStep['at'], string>> = {
    in: 'New chats can use it. To use it in a chat that is already open, reopen that chat.',
    out: 'Signed out. Chats that are open may keep their access until they are closed.',
    cancelled: 'You cancelled. Nothing was saved.',
}

function Shown({
    api,
    means,
    server,
    onChanged,
    lead,
}: Props & { means: NonNullable<McpConfig['signIn']> }) {
    const all = signInsOf(api.key)
    const step = useSyncExternalStore(all.subscribe, () => all.step(server.name))
    const { name, signInState } = server
    const at = step?.at
    const waiting = at === 'looking' || at === 'waiting'
    const unlisted = (step?.at === 'in' || step?.at === 'out') && !step.listed
    const signedIn = unlisted ? at === 'in' : signInState === 'signed-in'
    const main = useRef<HTMLButtonElement>(null)
    const pressed = useRef(false)

    // The list was read before this ended, here or while the page was closed.
    const readAgain = useEffectEvent(() => void onChanged().then(() => all.listed(name)))
    useEffect(() => {
        if (unlisted) readAgain()
    }, [unlisted])

    // The pressed button is replaced by the next one: the keyboard goes with it.
    useEffect(() => {
        const lost = !document.activeElement || document.activeElement === document.body
        if (pressed.current && lost) main.current?.focus()
    }, [waiting, signedIn])
    useEffect(() => {
        if (!lead) return
        main.current?.scrollIntoView?.({ block: 'center' })
        main.current?.focus()
    }, [lead])
    const press = (act: () => Promise<void>) => () => {
        pressed.current = true
        void act()
    }

    return (
        <div className="saya-mcp-sign-in">
            <div role="status">
                {step?.at === 'looking' ? (
                    <StatusText>Asking the server where to sign in.</StatusText>
                ) : step?.at === 'waiting' ? (
                    <>
                        <StatusText>Finish signing in in your browser.</StatusText>
                        <p className="saya-help">
                            {`This stops by itself after ${minutes(means.seconds)}.`}
                        </p>
                    </>
                ) : signedIn ? (
                    <StatusText tone="ok">Signed in</StatusText>
                ) : (
                    <StatusText tone="warning">
                        {signInState === 'unknown'
                            ? 'SAYA could not check whether you are signed in.'
                            : 'Needs sign-in'}
                    </StatusText>
                )}
                {at && NOTES[at] && <p className="saya-help">{NOTES[at]}</p>}
            </div>
            {step?.at === 'failed' && (
                <div role="alert">
                    <StatusText tone="error">
                        {step.doing === 'in' ? 'SAYA could not sign in' : 'SAYA could not sign out'}
                    </StatusText>
                    {step.why && <p className="saya-help">{step.why}</p>}
                </div>
            )}
            {step?.at === 'waiting' && step.address && (
                <input
                    className="saya-input"
                    readOnly
                    aria-label="Address to open in your browser"
                    value={step.address}
                    onFocus={e => e.currentTarget.select()}
                />
            )}
            <div className="saya-actions">
                {waiting ? (
                    <>
                        <button
                            key="cancel"
                            ref={main}
                            type="button"
                            className="saya-btn"
                            aria-label={`Cancel signing in to ${name}`}
                            onClick={press(() => all.cancel(means, name))}
                        >
                            Cancel
                        </button>
                        {step?.at === 'waiting' && !step.address && (
                            <button
                                type="button"
                                className="saya-btn"
                                data-variant="ghost"
                                onClick={() => void all.address(means, name)}
                            >
                                Browser did not open?
                            </button>
                        )}
                    </>
                ) : signedIn ? (
                    <button
                        key="out"
                        ref={main}
                        type="button"
                        className="saya-btn"
                        aria-label={`Sign out of ${name}`}
                        onClick={press(() => all.out(means, name))}
                    >
                        Sign out
                    </button>
                ) : (
                    <button
                        key="in"
                        ref={main}
                        type="button"
                        className="saya-btn"
                        data-variant="primary"
                        aria-label={`Sign in to ${name}`}
                        onClick={press(() => all.start(means, server))}
                    >
                        Sign in
                    </button>
                )}
            </div>
        </div>
    )
}

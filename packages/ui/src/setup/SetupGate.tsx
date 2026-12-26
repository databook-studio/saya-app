import type { AcpClient, SetupCheck } from '@saya/acp-client'
import { useState, type ReactNode } from 'react'
import { useLoad } from '../panel/useLoad'
import { serviceOf, type OwnService } from '../providers/own-service'
import type { Choice } from '../providers/types'
import { SetupFlow } from './SetupFlow'
import type { GatePhase, ProviderKeys } from './types'

/** What was set up at first run: its name, and that of an own address to keep. */
export interface NewService {
    name: string
    own?: OwnService
}

type Props = {
    client: AcpClient
    /** The host's key storage. Absent: setup is not offered. */
    keys: ProviderKeys | undefined
    /** Held by the app, because the engine restarts between saving and testing. */
    phase: GatePhase
    onPhase(phase: GatePhase): void
    /** The service just set up. Held by the app for the same reason. */
    service?: NewService | undefined
    onService?(service: NewService): void
    /** Starts the engine again so it reads the new settings. */
    onRestart(): void
    children: ReactNode
}

/**
 * Shows the setup flow instead of the chat when the engine says it is not configured (or has
 * problems). Anything it cannot find out, or the user skipping, lets the chat through.
 */
export function SetupGate(props: Props) {
    const { client, keys, phase, onPhase, service, onService, onRestart, children } = props
    const [failed, setFailed] = useState<SetupCheck>()
    const offered = keys !== undefined && client.capabilities?.saya.setup !== undefined
    const api = client.saya.setup
    const checking = offered && phase === 'auto'
    const status = useLoad(
        () => (checking ? api.status() : Promise.resolve(undefined)),
        `${checking}`
    )
    if (!offered || phase === 'dismissed') return children
    const screen = (body: ReactNode) => <div className="saya-root saya-setup-screen">{body}</div>
    const saved = (choice: Choice) => {
        const own = serviceOf(choice)
        onService?.({ name: choice.label ?? choice.provider.name, ...(own ? { own } : {}) })
        onPhase('testing')
        onRestart()
    }
    if (phase === 'testing')
        return screen(
            <SetupFlow
                api={api}
                keys={keys}
                startAt="test"
                name={service?.name}
                onSaved={saved}
                onDone={() => onPhase('dismissed')}
                onChange={said => {
                    setFailed(said)
                    onPhase('editing')
                }}
            />
        )
    if (phase === 'auto') {
        if (status.state === 'loading') return screen(<p role="status">Checking your setup…</p>)
        if (status.state === 'error') return children
        if (status.data?.configured && status.data.problems.length === 0) return children
    }
    const problems = phase === 'auto' && status.state === 'ready' ? status.data?.problems : []
    return screen(
        <SetupFlow
            api={api}
            keys={keys}
            problems={problems}
            failed={failed}
            onSaved={saved}
            onDone={() => onPhase('dismissed')}
            onSkip={() => onPhase('dismissed')}
        />
    )
}

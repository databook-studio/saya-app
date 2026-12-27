import { ChatShell, SetupGate, type GatePhase, type NewService } from '@saya/ui'
import { useMemo, useState } from 'react'
import type { ChatHost } from '@/shared/host'
import { createAppHost } from './app-host'
import type { Engine } from './connect'
import { Failure, Starting } from './screens'
import { useEngine } from './useEngine'

export interface AppProps {
    engine: Engine
    /** The host the chat runs on. Default: the native one. */
    host?: ChatHost
}

/** One engine for the whole app; chats choose their own folders. */
export function App({ engine, host }: AppProps) {
    const { state, restart } = useEngine(engine)
    // Kept here: the engine restarts between saving the settings and testing them.
    const [phase, setPhase] = useState<GatePhase>('auto')
    const [service, setService] = useState<NewService>()
    const chatHost = useMemo<ChatHost>(() => host ?? createAppHost(restart), [host, restart])

    switch (state.status) {
        case 'starting':
            return <Starting />
        case 'failed':
            return <Failure failure={state} onRestart={restart} />
        case 'ready':
            return (
                <SetupGate
                    client={state.client}
                    keys={chatHost.providerKeys}
                    phase={phase}
                    onPhase={setPhase}
                    service={service}
                    onService={setService}
                    onRestart={restart}
                >
                    <ChatShell client={state.client} host={chatHost} service={service?.own} />
                </SetupGate>
            )
        default: {
            const _never: never = state
            return _never
        }
    }
}

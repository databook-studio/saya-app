import type { AcpClient } from '@saya/acp-client'
import type { ChatHost } from './types'

/** Settings has a Providers page: the engine offers setup and the host can store keys. */
export const hasProviderPage = (client: AcpClient, host: ChatHost): boolean =>
    client.capabilities?.saya.setup !== undefined &&
    host.providerKeys !== undefined &&
    host.engine?.restart !== undefined

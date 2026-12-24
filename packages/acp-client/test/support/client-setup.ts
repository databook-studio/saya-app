import { AcpClient, type AcpClientOptions } from '../../src/client'
import { createMemoryPair } from '../../src/transport/memory'
import { TestAgent } from './test-agent'

export function setup(options: Partial<AcpClientOptions> = {}) {
    const { client: transport, agent: end } = createMemoryPair()
    const agent = new TestAgent(end)
    const client = new AcpClient({ transport, ...options })
    return { client, agent, transport }
}

export async function ready(options: Partial<AcpClientOptions> = {}) {
    const ctx = setup(options)
    await ctx.client.initialize()
    return ctx
}

/** The frames the scripted agent received for one method. */
export const sent = (agent: TestAgent, method: string) =>
    agent.received.filter(f => f.method === method)

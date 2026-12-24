import { describe, expect, it, vi } from 'vitest'
import { createMemoryPair } from './memory'

const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0))

describe('createMemoryPair', () => {
    it('delivers lines to the other end and records what was sent', async () => {
        const { client, agent } = createMemoryPair()
        const seen: string[] = []
        agent.onLine(line => seen.push(line))
        client.send('one')
        client.send('two')
        await tick()
        expect(seen).toEqual(['one', 'two'])
        expect(client.sent).toEqual(['one', 'two'])
    })

    it('closing one end closes both and refuses further sends', async () => {
        const { client, agent } = createMemoryPair()
        const onAgentClose = vi.fn()
        agent.onClose(onAgentClose)
        client.close()
        await tick()
        expect(onAgentClose).toHaveBeenCalledTimes(1)
        expect(() => client.send('late')).toThrow(/closed/)
    })

    it('fail ends an end with an error', () => {
        const { client } = createMemoryPair()
        const onClose = vi.fn()
        client.onClose(onClose)
        client.fail(new Error('crash'))
        expect(onClose.mock.calls[0]?.[0]).toBeInstanceOf(Error)
    })
})

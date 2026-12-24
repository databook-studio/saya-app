import { AcpClient, createMemoryPair, type PermissionRequest } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { ApprovalBroker, brokerFor } from './approvals'

const request: PermissionRequest = {
    sessionId: 's1',
    toolCall: { toolCallId: 't1', title: 'Run ls' },
    options: [
        { optionId: 'allow', name: 'Allow once', kind: 'allow_once' },
        { optionId: 'no', name: 'Reject', kind: 'reject_once' },
    ],
}

const ask = (broker: ApprovalBroker, signal = new AbortController().signal) =>
    Promise.resolve(broker.handler(request, { signal }))

describe('ApprovalBroker', () => {
    it('holds a request until the user answers, and never answers by itself', async () => {
        const broker = new ApprovalBroker()
        let settled = false
        void ask(broker).then(() => (settled = true))
        await Promise.resolve()
        expect(broker.getSnapshot()).toHaveLength(1)
        expect(settled).toBe(false)
    })

    it('returns the option the user chose, and removes the request', async () => {
        const broker = new ApprovalBroker()
        const answer = ask(broker)
        broker.choose(broker.getSnapshot()[0]!.id, 'allow')
        await expect(answer).resolves.toEqual({ outcome: 'selected', optionId: 'allow' })
        expect(broker.getSnapshot()).toHaveLength(0)
    })

    it('treats an option the engine did not offer as a denial', async () => {
        const broker = new ApprovalBroker()
        const answer = ask(broker)
        broker.choose(broker.getSnapshot()[0]!.id, 'allow-everything')
        await expect(answer).resolves.toEqual({ outcome: 'cancelled' })
    })

    it('denies on deny and on denyAll', async () => {
        const broker = new ApprovalBroker()
        const first = ask(broker)
        const second = ask(broker)
        broker.deny(broker.getSnapshot()[0]!.id)
        await expect(first).resolves.toEqual({ outcome: 'cancelled' })
        broker.denyAll()
        await expect(second).resolves.toEqual({ outcome: 'cancelled' })
        expect(broker.getSnapshot()).toHaveLength(0)
    })

    it('removes a stale request when the engine ends the turn, answering it as a denial', async () => {
        const broker = new ApprovalBroker()
        const controller = new AbortController()
        const answer = ask(broker, controller.signal)
        controller.abort()
        await expect(answer).resolves.toEqual({ outcome: 'cancelled' })
        expect(broker.getSnapshot()).toHaveLength(0)
    })

    it('denies a request that is already stale when it arrives', async () => {
        const broker = new ApprovalBroker()
        const controller = new AbortController()
        controller.abort()
        await expect(ask(broker, controller.signal)).resolves.toEqual({ outcome: 'cancelled' })
        expect(broker.getSnapshot()).toHaveLength(0)
    })

    it('ignores an answer for a request that is already gone', async () => {
        const broker = new ApprovalBroker()
        const answer = ask(broker)
        const id = broker.getSnapshot()[0]!.id
        broker.deny(id)
        broker.choose(id, 'allow')
        await expect(answer).resolves.toEqual({ outcome: 'cancelled' })
    })

    it('never carries an answer to a later request: ids are not reused', () => {
        const broker = new ApprovalBroker()
        void ask(broker)
        const first = broker.getSnapshot()[0]!.id
        broker.deny(first)
        void ask(broker)
        expect(broker.getSnapshot()[0]!.id).not.toBe(first)
    })

    it('notifies subscribers and stops after unsubscribe', () => {
        const broker = new ApprovalBroker()
        let calls = 0
        const off = broker.subscribe(() => calls++)
        void ask(broker)
        off()
        void ask(broker)
        expect(calls).toBe(1)
    })
})

describe('brokerFor', () => {
    it('is one broker per client', () => {
        const client = new AcpClient({ transport: createMemoryPair().client })
        expect(brokerFor(client)).toBeInstanceOf(ApprovalBroker)
        expect(brokerFor(client)).toBe(brokerFor(client))
        expect(brokerFor(new AcpClient({ transport: createMemoryPair().client }))).not.toBe(
            brokerFor(client)
        )
    })
})

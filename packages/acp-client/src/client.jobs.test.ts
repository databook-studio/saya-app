import { describe, expect, it } from 'vitest'
import { CapabilityError, RpcError } from './protocol/errors'
import { INIT_RESULT } from '../test/support/test-agent'
import { sent, setup } from '../test/support/client-setup'

const advertising = {
    ...INIT_RESULT,
    agentCapabilities: {
        ...INIT_RESULT.agentCapabilities,
        _meta: {
            saya: {
                childSessions: { maxChildren: 64 },
                jobs: { maxOutputBytes: 65536, maxJobs: 12, maxCommandChars: 200 },
                grants: { maxGrants: 192 },
                mcp: { maxServers: 32, maxErrorChars: 200 },
            },
        },
    },
}

async function ready(advertise = true) {
    const ctx = setup()
    if (advertise) ctx.agent.on('initialize', () => advertising)
    await ctx.client.initialize()
    return ctx
}

describe('capabilities', () => {
    it('reads the child, job, grant and MCP limits', async () => {
        const { client } = await ready()
        expect(client.capabilities?.saya).toMatchObject({
            childSessions: { maxChildren: 64 },
            jobs: { maxOutputBytes: 65536, maxJobs: 12, maxCommandChars: 200 },
            grants: { maxGrants: 192 },
            mcp: { maxServers: 32, maxErrorChars: 200 },
        })
    })
})

describe('jobs', () => {
    it('never calls a job method the engine did not advertise', async () => {
        const { client, agent } = await ready(false)
        await expect(client.saya.jobsList('s1')).rejects.toBeInstanceOf(CapabilityError)
        await expect(client.saya.jobsOutput('s1:1')).rejects.toBeInstanceOf(CapabilityError)
        await expect(client.saya.jobsStop('s1:1')).rejects.toBeInstanceOf(CapabilityError)
        expect(agent.received.filter(f => String(f.method).startsWith('_saya/jobs'))).toEqual([])
    })

    it('lists the jobs of a session', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/jobs/list', () => ({
            jobs: [
                { id: 's1:2', command: 'npm run dev', status: 'running', startedAt: 't2' },
                { id: 's1:1', command: 'make', status: 'exited', exitCode: 2, startedAt: 't1' },
                { id: 's1:0', command: 'x', status: 'killed', startedAt: 't0' },
            ],
        }))
        const jobs = await client.saya.jobsList('s1')
        expect(sent(agent, '_saya/jobs/list')[0]?.params).toEqual({ sessionId: 's1' })
        expect(jobs).toEqual([
            { id: 's1:2', command: 'npm run dev', status: 'running', startedAt: 't2' },
            { id: 's1:1', command: 'make', status: 'exited', exitCode: 2, startedAt: 't1' },
            { id: 's1:0', command: 'x', status: 'killed', startedAt: 't0' },
        ])
    })

    it('reads output from an offset with a limit and parses the window', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/jobs/output', () => ({
            text: 'hello\n',
            offset: 0,
            nextOffset: 6,
            totalBytes: 6,
            droppedBytes: 0,
            status: 'exited',
            exitCode: 0,
        }))
        const out = await client.saya.jobsOutput('s1:1', { offset: 0, limit: 65536 })
        expect(sent(agent, '_saya/jobs/output')[0]?.params).toEqual({
            jobId: 's1:1',
            offset: 0,
            limit: 65536,
        })
        expect(out).toEqual({
            text: 'hello\n',
            offset: 0,
            nextOffset: 6,
            totalBytes: 6,
            droppedBytes: 0,
            status: 'exited',
            exitCode: 0,
        })
    })

    it('stops a job and answers the status it ended with', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/jobs/stop', () => ({ status: 'killed' }))
        expect(await client.saya.jobsStop('s1:1')).toEqual({ status: 'killed' })
        expect(sent(agent, '_saya/jobs/stop')[0]?.params).toEqual({ jobId: 's1:1' })
    })

    it('passes the engine refusal of a bad job id through', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/jobs/stop', () => {
            throw { code: -32602, message: 'no such job' }
        })
        await expect(client.saya.jobsStop('nope')).rejects.toBeInstanceOf(RpcError)
    })
})

import { describe, expect, it } from 'vitest'
import { CapabilityError, RpcError } from './protocol/errors'
import { ready, sent, setup } from '../test/support/client-setup'

describe('sessions', () => {
    it('opens a session with cwd and an empty mcpServers list', async () => {
        const { client, agent } = await ready()
        agent.on('session/new', () => ({
            sessionId: 's1',
            modes: {
                currentModeId: 'ask',
                availableModes: [
                    { id: 'ask', name: 'Ask' },
                    { id: 'read-only', name: 'Read only', description: 'd' },
                ],
            },
            configOptions: [
                {
                    id: 'mode',
                    name: 'Mode',
                    category: 'mode',
                    type: 'select',
                    currentValue: 'ask',
                    options: [{ value: 'ask', name: 'Ask' }],
                },
            ],
        }))
        const opened = await client.newSession({ cwd: '/w' })
        expect(sent(agent, 'session/new')[0]?.params).toEqual({ cwd: '/w', mcpServers: [] })
        expect(opened.sessionId).toBe('s1')
        expect(opened.modes?.availableModes[1]).toEqual({
            id: 'read-only',
            name: 'Read only',
            description: 'd',
        })
        expect(opened.configOptions[0]).toMatchObject({ id: 'mode', currentValue: 'ask' })
    })

    it('tolerates a result with neither modes nor configOptions', async () => {
        const { client, agent } = await ready()
        agent.on('session/new', () => ({ sessionId: 's1' }))
        expect(await client.newSession({ cwd: '/w' })).toEqual({
            sessionId: 's1',
            modes: undefined,
            configOptions: [],
        })
    })

    it('rejects a new-session result without an id', async () => {
        const { client, agent } = await ready()
        agent.on('session/new', () => ({}))
        await expect(client.newSession({ cwd: '/w' })).rejects.toMatchObject({
            method: 'session/new',
        })
    })

    it('loads a session and keeps the id it asked for', async () => {
        const { client, agent } = await ready()
        agent.on('session/load', () => ({ modes: { currentModeId: 'ask', availableModes: [] } }))
        const opened = await client.loadSession({ sessionId: 's9', cwd: '/w' })
        expect(sent(agent, 'session/load')[0]?.params).toEqual({
            sessionId: 's9',
            cwd: '/w',
            mcpServers: [],
        })
        expect(opened.sessionId).toBe('s9')
    })

    it('lists sessions, with or without a folder', async () => {
        const { client, agent } = await ready()
        agent.on('session/list', () => ({
            sessions: [
                { sessionId: 's1', cwd: '/w', title: 'first', updatedAt: '2026-12-01T00:00:00Z' },
                { sessionId: 's2', cwd: '/w' },
            ],
        }))
        expect(await client.listSessions()).toEqual([
            { sessionId: 's1', cwd: '/w', title: 'first', updatedAt: '2026-12-01T00:00:00Z' },
            { sessionId: 's2', cwd: '/w' },
        ])
        await client.listSessions({ cwd: '/other' })
        expect(sent(agent, 'session/list').map(f => f.params)).toEqual([{}, { cwd: '/other' }])
    })

    it('closes a session and surfaces -32002 for an unknown one', async () => {
        const { client, agent } = await ready()
        agent.on('session/close', params => {
            if (params.sessionId === 'gone')
                throw Object.assign(new Error('not found'), { code: -32002 })
            return {}
        })
        await client.closeSession('s1')
        const error = await client.closeSession('gone').catch((e: unknown) => e)
        expect(error).toBeInstanceOf(RpcError)
        expect(error).toMatchObject({ code: -32002, method: 'session/close' })
    })

    it('gates list and close on the advertised capability', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => ({ protocolVersion: 1, agentCapabilities: {} }))
        await client.initialize()
        await expect(client.listSessions()).rejects.toBeInstanceOf(CapabilityError)
        await expect(client.closeSession('s')).rejects.toBeInstanceOf(CapabilityError)
        await expect(client.loadSession({ sessionId: 's', cwd: '/w' })).rejects.toBeInstanceOf(
            CapabilityError
        )
        expect(sent(agent, 'session/list')).toEqual([])
    })

    it('sets a config option and a mode', async () => {
        const { client, agent } = await ready()
        agent.on('session/set_config_option', () => ({
            configOptions: [
                {
                    id: 'model',
                    name: 'Model',
                    type: 'select',
                    currentValue: 'b',
                    options: [{ value: 'b', name: 'B' }],
                },
            ],
        }))
        agent.on('session/set_mode', () => ({}))
        const options = await client.setConfigOption('s1', 'model', 'b')
        expect(sent(agent, 'session/set_config_option')[0]?.params).toEqual({
            sessionId: 's1',
            configId: 'model',
            value: 'b',
        })
        expect(options[0]).toMatchObject({ id: 'model', currentValue: 'b' })
        await client.setMode('s1', 'read-only')
        expect(sent(agent, 'session/set_mode')[0]?.params).toEqual({
            sessionId: 's1',
            modeId: 'read-only',
        })
    })
})

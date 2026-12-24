import { describe, expect, it } from 'vitest'
import { INIT_RESULT } from '../test/support/test-agent'
import { ready, sent, setup } from '../test/support/client-setup'

const withBypass = (bypass: unknown) => ({
    ...INIT_RESULT,
    agentCapabilities: {
        ...INIT_RESULT.agentCapabilities,
        _meta: { saya: { setup: { version: 2 }, ...(bypass === undefined ? {} : { bypass }) } },
    },
})

describe('bypass: capability', () => {
    it.each([
        [{ allowed: true }, { allowed: true }],
        [{ allowed: false }, { allowed: false }],
        [{ allowed: 'yes' }, { allowed: false }],
        [undefined, undefined],
    ])('reads %j as %j', async (sent, expected) => {
        const ctx = setup()
        ctx.agent.on('initialize', () => withBypass(sent))
        await ctx.client.initialize()
        expect(ctx.client.capabilities?.saya.bypass).toEqual(expected)
    })
})

describe('bypass: modes and settings', () => {
    it('marks a mode the engine calls dangerous, and only that one', async () => {
        const { client, agent } = await ready()
        agent.on('session/new', () => ({
            sessionId: 's1',
            modes: {
                currentModeId: 'ask',
                availableModes: [
                    { id: 'ask', name: 'Ask' },
                    {
                        id: 'bypass',
                        name: 'Bypass permissions',
                        _meta: { saya: { dangerous: true } },
                    },
                    { id: 'x', name: 'X', _meta: { saya: { dangerous: 'true' } } },
                ],
            },
            configOptions: [],
        }))
        const modes = (await client.newSession({ cwd: '/w' })).modes!.availableModes
        expect(modes[0]).toEqual({ id: 'ask', name: 'Ask' })
        expect(modes[1]).toEqual({ id: 'bypass', name: 'Bypass permissions', dangerous: true })
        expect(modes[2]).toEqual({ id: 'x', name: 'X' })
    })

    it('reads allowBypassInEditors from the settings, with its layer', async () => {
        const ctx = setup()
        ctx.agent.on('initialize', () => withBypass(undefined))
        await ctx.client.initialize()
        ctx.agent.on('_saya/setup/settings', () => ({
            allowBypassInEditors: { value: true, layer: 'user', editable: true },
            values: [],
        }))
        expect(await ctx.client.saya.setup.settings()).toEqual({
            allowBypassInEditors: { value: true, layer: 'user', editable: true },
            values: [],
        })
        ctx.agent.on('_saya/setup/settings', () => ({ values: [] }))
        expect(await ctx.client.saya.setup.settings()).toEqual({ values: [] })
    })

    it('sends the opt-in as a boolean setting in the plan', async () => {
        const ctx = setup()
        ctx.agent.on('initialize', () => withBypass(undefined))
        await ctx.client.initialize()
        ctx.agent.on('_saya/setup/plan', () => ({
            planId: 'p',
            file: '/c.toml',
            created: false,
            changes: [{ path: 'permissions.allow_bypass_in_editors', after: 'true' }],
        }))
        await ctx.client.saya.setup.plan({ settings: { allowBypassInEditors: true } })
        expect(sent(ctx.agent, '_saya/setup/plan')[0]?.params).toEqual({
            settings: { allowBypassInEditors: true },
        })
    })
})

import { describe, expect, it, vi } from 'vitest'
import { chatChoices } from './chat-choices'
import { cleanSettings, DEFAULT_SETTINGS, SettingsStore } from './settings-store'
import { emptySession } from '../state/session-view'
import type { StoreState } from '../state/types'

describe('cleanSettings', () => {
    it('falls back to the defaults for anything that is not valid', () => {
        for (const raw of [undefined, null, 3, 'x', [], {}, { theme: 5, notifications: 'no' }])
            expect(cleanSettings(raw)).toEqual(DEFAULT_SETTINGS)
        expect(cleanSettings({ theme: 'neon' }).theme).toBe('system')
    })

    it('keeps valid values and bounds the saved choices', () => {
        expect(
            cleanSettings({
                theme: 'dark',
                textSize: 100,
                notifications: false,
                restoreLastChat: false,
                defaultMode: 'read-only',
                defaultModel: 'saya-deep',
                keepAwake: false,
                startSuggestions: false,
                menuBarIcon: false,
                shortTitles: false,
                modelReminders: false,
                checkUpdates: false,
                checkPullRequests: true,
            })
        ).toEqual({
            checkUpdates: false,
            checkPullRequests: true,
            keepAwake: false,
            startSuggestions: false,
            menuBarIcon: false,
            shortTitles: false,
            modelReminders: false,
            theme: 'dark',
            textSize: 100,
            notifications: false,
            restoreLastChat: false,
            defaultMode: 'read-only',
            defaultModel: 'saya-deep',
            localHosts: [],
            favouriteModels: [],
            hiddenModels: [],
        })
        expect(cleanSettings({ defaultModel: 'x'.repeat(201) }).defaultModel).toBeUndefined()
        expect(cleanSettings({ defaultMode: '' }).defaultMode).toBeUndefined()
    })

    it('keeps the Mac awake while a chat runs unless the user turned that off', () => {
        expect(DEFAULT_SETTINGS.keepAwake).toBe(true)
        expect(cleanSettings({ keepAwake: 'no' }).keepAwake).toBe(true)
        expect(cleanSettings({ keepAwake: false }).keepAwake).toBe(false)
    })

    it('checks for updates unless the user turned that off', () => {
        expect(DEFAULT_SETTINGS.checkUpdates).toBe(true)
        expect(cleanSettings({ checkUpdates: 'no' }).checkUpdates).toBe(true)
        expect(cleanSettings({ checkUpdates: false }).checkUpdates).toBe(false)
    })

    it('leaves GitHub alone unless the user asked', () => {
        expect(DEFAULT_SETTINGS.checkPullRequests).toBe(false)
        expect(cleanSettings({ checkPullRequests: 'yes' }).checkPullRequests).toBe(false)
    })

    it('shows the menu-bar icon unless the user hid it', () => {
        expect(DEFAULT_SETTINGS.menuBarIcon).toBe(true)
        expect(cleanSettings({ menuBarIcon: 'no' }).menuBarIcon).toBe(true)
        expect(cleanSettings({ menuBarIcon: false }).menuBarIcon).toBe(false)
    })

    it('never keeps a default mode that would skip approvals', () => {
        for (const id of ['bypass', 'bypassPermissions', 'yolo', 'dont-ask', 'auto-approve'])
            expect(cleanSettings({ defaultMode: id }).defaultMode, id).toBeUndefined()
    })
})

describe('SettingsStore', () => {
    it('loads what was saved, saves each change whole, and never saves before the load', async () => {
        const save = vi.fn(async () => undefined)
        const store = new SettingsStore({
            load: async () => ({ theme: 'dark', notifications: false }),
            save,
        })
        store.update({ restoreLastChat: false })
        expect(save).not.toHaveBeenCalled()
        await store.hydrate()
        await store.flush()
        expect(store.getSnapshot()).toMatchObject({
            theme: 'dark',
            notifications: false,
            restoreLastChat: false,
        })
        store.update({ theme: 'light' })
        await store.flush()
        expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ theme: 'light' }))
    })

    it('refuses a bypass mode even when asked to save one', () => {
        const store = new SettingsStore(undefined)
        store.update({ defaultMode: 'bypass' })
        expect(store.getSnapshot().defaultMode).toBeUndefined()
    })
})

describe('chatChoices', () => {
    const state = (modes: unknown): StoreState =>
        ({
            sessions: { a: { ...emptySession('a', '/w'), modes } },
            activeId: 'a',
        }) as unknown as StoreState

    it('lists the engine modes without any bypass mode, and no model without the option', () => {
        const choices = chatChoices(
            state({
                currentModeId: 'ask',
                availableModes: [
                    { id: 'ask', name: 'Ask' },
                    { id: 'bypass', name: 'Bypass permissions' },
                ],
            })
        )
        expect(choices.modes.map(m => m.id)).toEqual(['ask'])
        expect(choices.model).toBeUndefined()
    })

    it('is empty before any chat is open', () => {
        expect(chatChoices({ sessions: {}, activeId: undefined } as unknown as StoreState)).toEqual(
            {
                modes: [],
                model: undefined,
            }
        )
    })
})

describe('local hosts', () => {
    it('keeps up to four distinct loopback addresses without credentials', () => {
        const hosts = cleanSettings({
            localHosts: [
                'http://localhost:11434',
                'http://localhost:11434',
                'ftp://localhost',
                'http://u:p@localhost:1',
                7,
                'https://127.0.0.1:1',
                'http://[::1]:2',
                'http://localhost:3',
                'http://localhost:4',
            ],
        }).localHosts
        expect(hosts).toEqual([
            'http://localhost:11434',
            'https://127.0.0.1:1',
            'http://[::1]:2',
            'http://localhost:3',
        ])
        expect(cleanSettings({ localHosts: 'http://localhost:1' }).localHosts).toEqual([])
    })

    it('drops a host that is not on this computer, even one saved by an earlier version', () => {
        expect(
            cleanSettings({
                localHosts: ['http://nas:11434', 'http://192.168.1.20:11434', 'http://localhost:1'],
            }).localHosts
        ).toEqual(['http://localhost:1'])
    })

    it('keeps the saved hosts when a load finishes after nothing was changed', async () => {
        const store = new SettingsStore({
            load: async () => ({ localHosts: ['http://localhost:11434'] }),
            save: async () => undefined,
        })
        await store.hydrate()
        expect(store.getSnapshot().localHosts).toEqual(['http://localhost:11434'])
    })
})

describe('favourite and hidden models', () => {
    it('keeps distinct provider/model entries and drops anything else', () => {
        const out = cleanSettings({
            favouriteModels: [
                'openai/gpt-x',
                'openai/gpt-x',
                'no-slash',
                7,
                '',
                '/m',
                'p/',
                'or/meta/llama-3',
            ],
            hiddenModels: ['groq/g-1', null, 'x'.repeat(201)],
        })
        expect(out.favouriteModels).toEqual(['openai/gpt-x', 'or/meta/llama-3'])
        expect(out.hiddenModels).toEqual(['groq/g-1'])
        expect(cleanSettings({ favouriteModels: 'openai/gpt-x' }).favouriteModels).toEqual([])
    })

    it('keeps at most one hundred of each', () => {
        const many = Array.from({ length: 150 }, (_, i) => `p/m${i}`)
        expect(cleanSettings({ favouriteModels: many }).favouriteModels).toHaveLength(100)
        expect(cleanSettings({ hiddenModels: many }).hiddenModels).toHaveLength(100)
    })

    it('starts with none, and is kept by an update', () => {
        expect(DEFAULT_SETTINGS.favouriteModels).toEqual([])
        const store = new SettingsStore(undefined)
        store.update({ favouriteModels: ['openai/gpt-x'] })
        expect(store.getSnapshot().favouriteModels).toEqual(['openai/gpt-x'])
    })
})

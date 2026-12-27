import { createMemoryPair } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { remindersHost } from '../../test/reminders-host'
import { createChatClient, declaresReminders } from './questions'

describe('what a client told the engine about reminders', () => {
    it('is remembered for it', () => {
        const make = (reminders?: Parameters<typeof createChatClient>[0]['reminders']) =>
            createChatClient({ transport: createMemoryPair().client, reminders })
        expect(declaresReminders(make())).toBe(false)
        const host = remindersHost().host
        expect(declaresReminders(make({ host, enabled: async () => true }))).toBe(true)
    })
})

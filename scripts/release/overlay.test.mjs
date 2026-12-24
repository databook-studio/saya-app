import { describe, expect, it } from 'vitest'
import { overlay } from './overlay.mjs'

describe('release config overlay', () => {
    it('gives each channel its own feed on our domain', () => {
        for (const channel of ['beta', 'stable'])
            expect(overlay(channel).plugins.updater.endpoints).toEqual([
                `https://saya.databookstudio.com/updates/${channel}/latest.json`,
            ])
    })

    it('refuses any other channel', () => expect(() => overlay('')).toThrow(/channel/))
})

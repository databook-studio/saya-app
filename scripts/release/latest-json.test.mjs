import { describe, expect, it } from 'vitest'
import { assetNames, latestJson } from './latest-json.mjs'

const names = assetNames('0.1.1')
const signatures = { [names.macUpdate]: 'mac-sig\n', [names.windows]: 'win-sig' }
const make = over =>
    latestJson({
        version: '0.1.1',
        tag: 'v0.1.1-beta',
        repository: 'o/r',
        signatures,
        date: new Date('2027-01-02T03:04:05Z'),
        ...over,
    })

describe('the update feed', () => {
    it('points both Macs at the one universal package and Windows at its installer', () => {
        const feed = make({})
        const base = 'https://github.com/o/r/releases/download/v0.1.1-beta'
        const mac = { signature: 'mac-sig', url: `${base}/SAYA_0.1.1_universal.app.tar.gz` }
        expect(feed).toEqual({
            version: '0.1.1',
            notes: 'https://saya.databookstudio.com/releases/v0.1.1-beta/',
            pub_date: '2027-01-02T03:04:05.000Z',
            platforms: {
                'darwin-aarch64': mac,
                'darwin-x86_64': mac,
                'windows-x86_64': {
                    signature: 'win-sig',
                    url: `${base}/SAYA_0.1.1_x64-setup.exe`,
                },
            },
        })
    })

    it('is not written with a signature missing', () => {
        expect(() => make({ signatures: { [names.windows]: 'x' } })).toThrow(/universal/)
    })
})

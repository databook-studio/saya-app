import { describe, expect, it } from 'vitest'
import { machineWords } from './platform'
import { providerName } from './provider-name'

const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/130'
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15'

describe('machineWords', () => {
    it('names the machine and the tray the way each system does', () => {
        expect(machineWords(MAC)).toEqual({ machine: 'Mac', tray: 'menu bar' })
        expect(machineWords(WINDOWS)).toEqual({ machine: 'computer', tray: 'system tray' })
        expect(machineWords(LINUX)).toEqual({ machine: 'computer', tray: 'system tray' })
    })
})

describe('providerName', () => {
    it('writes known providers as they spell themselves and leaves other names alone', () => {
        expect(providerName('openai')).toBe('OpenAI')
        expect(providerName('openrouter')).toBe('OpenRouter')
        expect(providerName('xai')).toBe('xAI')
        expect(providerName('lm_studio')).toBe('LM Studio')
        expect(providerName('my-gateway')).toBe('my-gateway')
        expect(providerName('constructor')).toBe('constructor')
    })
})

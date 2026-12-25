import { describe, expect, it, vi } from 'vitest'
import type { AcpClient } from '@saya/acp-client'
import { mcpConfig, webSearchConfig } from './tool-pages'
import type { ChatHost } from './types'

const client = (saya: object) => ({ capabilities: { saya }, saya: {} }) as unknown as AcpClient
const host = {
    openExternal: vi.fn(),
    providerKeys: { store: vi.fn(), remove: vi.fn() },
} as ChatHost
const NEW = {
    mcp: { maxServers: 32, config: { maxConfigured: 8, testSeconds: 30 } },
    setup: { version: 3, webSearch: { providers: ['searxng', 'brave'], test: true } },
}

describe('the MCP and web search pages', () => {
    it('are offered only by an engine that says it can, on a host that keeps keys', () => {
        expect(mcpConfig(client(NEW), host)).toBeDefined()
        expect(mcpConfig(client(NEW), host)?.signIn).toBeUndefined()
        const signs = client({ ...NEW, mcp: { ...NEW.mcp, signIn: { seconds: 300 } } })
        expect(mcpConfig(signs, host)?.signIn?.seconds).toBe(300)
        expect(webSearchConfig(client(NEW), host)?.services).toEqual(['searxng', 'brave'])
        const older = client({ mcp: { maxServers: 32 }, setup: { version: 3 } })
        expect(mcpConfig(older, host)).toBeUndefined()
        expect(webSearchConfig(older, host)).toBeUndefined()
        const keyless = { openExternal: vi.fn() } as ChatHost
        expect(mcpConfig(client(NEW), keyless)).toBeUndefined()
        expect(webSearchConfig(client(NEW), keyless)).toBeUndefined()
    })
})

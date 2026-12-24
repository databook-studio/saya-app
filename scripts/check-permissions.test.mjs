import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
    allowedCommands,
    checkPermissions,
    checkTree,
    registeredCommands,
} from './check-permissions.mjs'

const LIB = `
    .invoke_handler(tauri::generate_handler![
        engine::commands::engine_start,
        engine::commands::engine_send,
        smoke::smoke_config,
    ])`

const TOML = `
[[permission]]
identifier = "allow-engine-start"
commands.allow = ["engine_start"]

[[permission]]
identifier = "allow-engine-send"
commands.allow = ["engine_send"]

[[permission]]
identifier = "allow-smoke-config"
commands.allow = ["smoke_config"]

[[set]]
identifier = "allow-app-commands"
permissions = ["allow-engine-start", "allow-engine-send", "allow-smoke-config"]
`

const CAP = JSON.stringify({
    webviews: ['main'],
    permissions: ['allow-app-commands', 'opener:allow-open-url'],
})

describe('check-permissions', () => {
    it('fails when the capability reaches child webviews, other webviews or remote URLs', () => {
        const bad = extra =>
            checkPermissions({
                lib: LIB,
                toml: TOML,
                capability: JSON.stringify({ ...JSON.parse(CAP), ...extra }),
            }).join('\n')
        expect(bad({ windows: ['main'] })).toMatch(/must not use "windows"/)
        expect(bad({ webviews: ['main', 'preview'] })).toMatch(/webviews \["main"\] only/)
        expect(bad({ webviews: ['*'] })).toMatch(/webviews \["main"\] only/)
        expect(bad({ remote: { urls: ['http://localhost:*'] } })).toMatch(/remote/)
    })

    it('reads the registered commands by their snake_case function name', () => {
        expect(registeredCommands(LIB)).toEqual(['engine_send', 'engine_start', 'smoke_config'])
    })

    it('reads the allow-listed commands', () => {
        expect(allowedCommands(TOML)).toEqual(['engine_send', 'engine_start', 'smoke_config'])
    })

    it('passes when the sets match and the capability uses the set', () => {
        expect(checkPermissions({ lib: LIB, toml: TOML, capability: CAP })).toEqual([])
    })

    it('fails for a registered command that is not allow-listed', () => {
        const lib = LIB.replace(
            'smoke::smoke_config,',
            'smoke::smoke_config,\n        x::extra_cmd,'
        )
        const errors = checkPermissions({ lib, toml: TOML, capability: CAP })
        expect(errors.join('\n')).toMatch(/extra_cmd.*not in permissions\/app.toml/)
    })

    it('fails for an allow-listed command that is not registered', () => {
        const toml = `${TOML}\n[[permission]]\nidentifier = "allow-ghost"\ncommands.allow = ["ghost"]\n`
        const errors = checkPermissions({ lib: LIB, toml, capability: CAP })
        expect(errors.join('\n')).toMatch(/ghost.*not registered/)
    })

    it('fails when a permission is missing from the allow-app-commands set', () => {
        const toml = TOML.replace(', "allow-smoke-config"', '')
        const errors = checkPermissions({ lib: LIB, toml, capability: CAP })
        expect(errors.join('\n')).toMatch(/allow-smoke-config.*allow-app-commands/)
    })

    it('fails when the capability does not grant the set, or grants a wildcard', () => {
        const none = checkPermissions({ lib: LIB, toml: TOML, capability: '{"permissions":[]}' })
        expect(none.join('\n')).toMatch(/allow-app-commands/)
        const wide = checkPermissions({
            lib: LIB,
            toml: TOML,
            capability: JSON.stringify({ permissions: ['allow-app-commands', 'shell:default'] }),
        })
        expect(wide.join('\n')).toMatch(/shell:default/)
    })

    it('fails when no commands are registered (a vacuous pass)', () => {
        expect(checkPermissions({ lib: '', toml: TOML, capability: CAP }).join('\n')).toMatch(
            /no registered commands/
        )
    })

    it('checks a real tree layout on disk', () => {
        const root = mkdtempSync(join(tmpdir(), 'perm-'))
        mkdirSync(join(root, 'src'), { recursive: true })
        mkdirSync(join(root, 'permissions'))
        mkdirSync(join(root, 'capabilities'))
        writeFileSync(join(root, 'src/lib.rs'), LIB)
        writeFileSync(join(root, 'permissions/app.toml'), TOML)
        writeFileSync(join(root, 'capabilities/default.json'), CAP)
        expect(checkTree(root)).toEqual([])
    })
})

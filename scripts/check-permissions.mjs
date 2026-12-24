#!/usr/bin/env node
// Fails when the commands registered in src-tauri/src/lib.rs and the allow-list in
// src-tauri/permissions/app.toml differ in either direction, when a permission is not in
// the `allow-app-commands` set, or when the capability grants anything broader than the
// reviewed list. Tauri identifies commands by their snake_case name.
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SET_ID = 'allow-app-commands'
// Plugin permissions the main window may hold. Adding one is a reviewed change to this list.
const ALLOWED_PLUGIN_PERMISSIONS = new Set([
    'core:event:allow-listen',
    'core:event:allow-unlisten',
    'notification:allow-is-permission-granted',
    'notification:allow-request-permission',
    'opener:allow-open-url',
])

export function registeredCommands(lib) {
    const block = /generate_handler!\s*\[([\s\S]*?)\]/.exec(lib)?.[1] ?? ''
    return block
        .split(',')
        .map(entry => entry.trim().split('::').pop())
        .filter(Boolean)
        .sort()
}

export function allowedCommands(toml) {
    const names = []
    for (const match of toml.matchAll(/commands\.allow\s*=\s*\[([^\]]*)\]/g)) {
        for (const name of match[1].matchAll(/"([^"]+)"/g)) names.push(name[1])
    }
    return names.sort()
}

function permissionIds(toml) {
    return [...toml.matchAll(/\[\[permission\]\]\s*\nidentifier\s*=\s*"([^"]+)"/g)].map(m => m[1])
}

function setMembers(toml) {
    const set = /\[\[set\]\][\s\S]*?permissions\s*=\s*\[([^\]]*)\]/.exec(toml)?.[1] ?? ''
    return [...set.matchAll(/"([^"]+)"/g)].map(m => m[1])
}

export function checkPermissions({ lib, toml, capability }) {
    const errors = []
    const registered = registeredCommands(lib)
    const allowed = allowedCommands(toml)
    if (registered.length === 0) errors.push('no registered commands found in lib.rs')
    for (const name of registered)
        if (!allowed.includes(name))
            errors.push(`${name}: registered but not in permissions/app.toml`)
    for (const name of allowed)
        if (!registered.includes(name))
            errors.push(`${name}: allow-listed but not registered in lib.rs`)
    const members = setMembers(toml)
    for (const id of permissionIds(toml))
        if (!members.includes(id)) errors.push(`${id}: not in the ${SET_ID} set`)
    const parsed = JSON.parse(capability)
    // The preview webview is a child of the main window. A `windows` entry would reach every
    // webview in that window, so the grant names the one webview instead, and never a remote URL.
    if (JSON.stringify(parsed.webviews) !== JSON.stringify(['main']))
        errors.push('capability must be scoped to webviews ["main"] only')
    if ('windows' in parsed)
        errors.push('capability must not use "windows" (it reaches child webviews)')
    if ('remote' in parsed) errors.push('capability must not grant remote URLs')
    const granted = parsed.permissions.map(p => (typeof p === 'string' ? p : p.identifier))
    if (!granted.includes(SET_ID)) errors.push(`capability does not grant ${SET_ID}`)
    for (const id of granted) {
        if (id !== SET_ID && !ALLOWED_PLUGIN_PERMISSIONS.has(id))
            errors.push(`${id}: not on the reviewed plugin permission list`)
    }
    return errors
}

export function checkTree(tauriDir) {
    return checkPermissions({
        lib: readFileSync(join(tauriDir, 'src/lib.rs'), 'utf8'),
        toml: readFileSync(join(tauriDir, 'permissions/app.toml'), 'utf8'),
        capability: readFileSync(join(tauriDir, 'capabilities/default.json'), 'utf8'),
    })
}

function main() {
    const errors = checkTree(join(root, 'apps/desktop/src-tauri'))
    if (errors.length > 0) {
        for (const error of errors) console.error(`check:permissions: ${error}`)
        process.exit(1)
    }
    console.warn('check:permissions: ok')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()

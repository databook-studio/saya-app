import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const tauri = 'apps/desktop/src-tauri'
const nsis = JSON.parse(read(`${tauri}/tauri.conf.json`)).bundle.windows.nsis

const hooks = () => read(`${tauri}/${nsis.installerHooks}`)
/** The hook's instructions, without comments. */
const code = () =>
    hooks()
        .split('\n')
        .map(line => line.trim())
        .filter(line => line && !line.startsWith(';'))
const quoted = text => [...text.matchAll(/"([^"]*)"/g)].map(found => found[1])
const APP = '$APPDATA\\${BUNDLEID}'

/** Every file the app itself writes in its data folder, by the lists in its own source. */
function ownFiles() {
    const migrate = read(`${tauri}/src/appdata/migrate.rs`)
    const list = migrate.match(/const FILES: \[&str; \d+\] = \[([^\]]*)\]/)[1]
    const attached = [...read(`${tauri}/src/lib.rs`).matchAll(/dir\.join\("([^"]+\.json)"\)/g)]
    const reach = read(`${tauri}/src/reach/store.rs`).match(/const FILE: &str = "([^"]+)"/)[1]
    const chats = read(`${tauri}/src/chats/mod.rs`).match(/const RECORD: &str = "([^"]+)"/)[1]
    const own = [...quoted(list), ...attached.map(found => found[1]), reach, chats]
    return [...new Set(own)].sort()
}

/** The reminders' lock and the files put aside as damaged: never written through a `.tmp`. */
function besideTheFiles() {
    const source = read(`${tauri}/src/reminders/file.rs`)
    const damaged = source.match(/const DAMAGED: \[&str; \d+\] = \[([^\]]*)\]/)[1]
    const lock = source.match(/with_extension\("(lock)"\)/)[1]
    return [...quoted(damaged), `reminders.${lock}`]
}

/**
 * The installer's template removes the whole data folder when "delete the app's data" is ticked,
 * and chat worktrees live inside it. The hook takes that step over.
 */
describe('the Windows uninstaller', () => {
    it('switches the whole-folder removal off before it runs', () => {
        const lines = code()
        const start = lines.indexOf('!macro NSIS_HOOK_PREUNINSTALL')
        const end = lines.indexOf('!macroend', start)
        const before = lines.slice(start, end)
        expect(start).toBeGreaterThanOrEqual(0)
        expect(before).toContain('${If} $DeleteAppDataCheckboxState = 1')
        expect(before).toContain('${AndIf} $UpdateMode <> 1')
        expect(before.at(-1)).toBe('StrCpy $DeleteAppDataCheckboxState 0')
    })

    it('never removes a folder with everything in it where a worktree could be', () => {
        const recursive = code().filter(line => /^rmdir\s+\/r\b/i.test(line))
        expect(recursive.flatMap(quoted).sort()).toEqual([
            `${APP}\\preview-webview`,
            '$LOCALAPPDATA\\${BUNDLEID}',
        ])
    })

    it('removes, by name, every file the app keeps and nothing it does not', () => {
        const removed = code()
            .filter(line => line.startsWith('Delete '))
            .flatMap(quoted)
            // The app's marks inside a chat's folder, which have a test of their own.
            .filter(path => !path.includes('\\chats\\$1\\'))
            .map(path => path.replace(`${APP}\\`, ''))
            .sort()
        const files = ownFiles()
        expect(files).toContain('git-trust.json')
        const expected = files.flatMap(name => [name, `${name}.tmp`])
        expect(files).toContain('reminders.json')
        expect(removed).toEqual(
            [...expected, ...besideTheFiles(), 'moved-from-dev.saya.app'].sort()
        )
    })

    it('removes its own login entry, whether or not the data goes, but not in an update', () => {
        const name = read(`${tauri}/src/reach/login/windows.rs`).match(
            /const NAME: &str = "([^"]+)"/
        )[1]
        const lines = code()
        const start = lines.indexOf('!macro NSIS_HOOK_POSTUNINSTALL')
        const after = lines.slice(start, lines.indexOf('${If} $SayaDeleteData = 1', start))
        const run = 'Software\\Microsoft\\Windows\\CurrentVersion'
        expect(after).toEqual([
            '!macro NSIS_HOOK_POSTUNINSTALL',
            '${If} $UpdateMode <> 1',
            `DeleteRegValue HKCU "${run}\\Run" "${name}"`,
            `DeleteRegValue HKCU "${run}\\Explorer\\StartupApproved\\Run" "${name}"`,
            '${EndIf}',
        ])
    })

    it('keeps the record of the worktrees while any is left, and says where they are', () => {
        const text = code().join('\n')
        const kept = text.indexOf(`\${If} \${FileExists} "${APP}\\worktrees\\*.*"`)
        expect(kept).toBeGreaterThan(0)
        const [then, otherwise] = text.slice(kept).split('${Else}')
        expect(then).toMatch(/MessageBox .*\$APPDATA\\\$\{BUNDLEID\}\\worktrees.*\/SD IDOK/)
        expect(then).not.toContain('worktrees.json')
        expect(otherwise).toContain(`Delete "${APP}\\worktrees.json"`)
    })

    it('keeps the folders of chats without one while any holds anything, and says where', () => {
        const name = read(`${tauri}/src/chats/mod.rs`).match(/join\("(chats)"\)/)[1]
        const lines = code()
        // Empty ones go, without /r; the app's own mark would keep an empty folder alive.
        const mark = lines.indexOf(`Delete "${APP}\\${name}\\$1\\.git"`)
        expect(mark).toBeGreaterThan(0)
        expect(lines.indexOf(`RMDir "${APP}\\${name}\\$1"`)).toBeGreaterThan(mark)
        const text = lines.join('\n')
        const kept = text.indexOf(`\${If} \${FileExists} "${APP}\\${name}\\*.*"`)
        expect(kept).toBeGreaterThan(0)
        const [then, otherwise] = text.slice(kept).split('${Else}')
        expect(then).toMatch(/MessageBox .*\$APPDATA\\\$\{BUNDLEID\}\\chats.*\/SD IDOK/)
        expect(then).not.toContain('chats.json')
        expect(otherwise).toContain(`Delete "${APP}\\chats.json"`)
    })

    it('says on the box what it deletes and what it does not', () => {
        const language = read(`${tauri}/${nsis.customLanguageFiles.English}`)
        expect(language).toContain(
            'LangString deleteAppData ${LANG_ENGLISH} ' +
                '"Delete settings, drafts and browser data (chats, worktrees stay)"'
        )
    })

    it('is tried on Windows with the box ticked, against a worktree with work in it', () => {
        const check = read('scripts/ci/install-check.ps1')
        expect(check).toContain("'/S', '/DELETEAPPDATA'")
        expect(check).toContain('unsaved.txt')
        expect(check).toContain('chats/2026-01-02-0a1b2c3d')
        expect(read('.github/workflows/windows.yml')).toContain('install-check.ps1')
    })
})

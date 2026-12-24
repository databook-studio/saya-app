import { existsSync, mkdirSync, symlinkSync } from 'node:fs'
import { delimiter, join } from 'node:path'

/** What Windows itself provides to every process; none of it is about the person. */
const MACHINE = [
    'SystemRoot',
    'SystemDrive',
    'windir',
    'ComSpec',
    'PATHEXT',
    'ProgramData',
    'ProgramFiles',
    'ProgramFiles(x86)',
    'ProgramW6432',
    'NUMBER_OF_PROCESSORS',
    'PROCESSOR_ARCHITECTURE',
    'OS',
]

/** `SAYA_LIVE_NO_GIT=1` runs the engine as on a computer without git. */
export const noGit = process.env.SAYA_LIVE_NO_GIT === '1'

/** What the live tests have the engine run, for the PATH that holds no git. */
const UNIX_TOOLS = ['sh', 'cat', 'echo', 'ls', 'mkdir', 'mktemp', 'rm', 'sleep']

/** A folder of the few tools above and nothing else. */
function toolsWithoutGit(temp: string): string {
    const folder = join(temp, 'no-git-bin')
    mkdirSync(folder, { recursive: true })
    for (const tool of UNIX_TOOLS) {
        const real = [`/bin/${tool}`, `/usr/bin/${tool}`].find(path => existsSync(path))
        if (real && !existsSync(join(folder, tool))) symlinkSync(real, join(folder, tool))
    }
    return folder
}

const GIT_NAMES = ['git.exe', 'git.cmd', 'git.bat']
const holdsGit = (folder: string) => GIT_NAMES.some(name => existsSync(join(folder, name)))

/** The system's folders and git's; without git, this computer's PATH less every git on it. */
function windowsFolders(system: string): string[] {
    const path = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
    if (noGit) return path.filter(folder => !holdsGit(folder))
    return [join(system, 'System32'), system, ...path.filter(holdsGit).slice(0, 1)]
}

/**
 * A throwaway environment for a real engine: its home and temporary folder are the test's own,
 * and nothing of this computer's user reaches it.
 */
export function engineEnv(home: string, temp: string): Record<string, string> {
    const own = {
        HOME: home,
        USERPROFILE: home,
        XDG_CONFIG_HOME: join(home, '.config'),
        XDG_DATA_HOME: join(home, '.local/share'),
        XDG_STATE_HOME: join(home, '.local/state'),
        XDG_CACHE_HOME: join(home, '.cache'),
    }
    if (process.platform !== 'win32') {
        const path = noGit ? toolsWithoutGit(temp) : '/usr/bin:/bin'
        return { ...own, TMPDIR: temp, PATH: path }
    }
    const roaming = join(home, 'AppData', 'Roaming')
    const local = join(home, 'AppData', 'Local')
    for (const dir of [roaming, local]) mkdirSync(dir, { recursive: true })
    const system = process.env.SystemRoot ?? 'C:\\Windows'
    const machine = MACHINE.flatMap(name => {
        const value = process.env[name]
        return value === undefined ? [] : [[name, value] as const]
    })
    return {
        ...Object.fromEntries(machine),
        ...own,
        APPDATA: roaming,
        LOCALAPPDATA: local,
        TEMP: temp,
        TMP: temp,
        PATH: windowsFolders(system).join(delimiter),
    }
}

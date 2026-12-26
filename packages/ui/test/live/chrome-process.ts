import { spawn, type ChildProcess } from 'node:child_process'
import { rmSync } from 'node:fs'

/** Its own process group except on Windows, so that its helper processes can be ended too. */
const GROUP = process.platform !== 'win32'
const PATIENCE = 5000

const pause = (ms: number) => new Promise(done => setTimeout(done, ms))

export interface Chrome {
    /**
     * Ends it: `ask` requests that it closes itself, and it is killed only if it has not.
     * Returns once no process of its group is left.
     */
    end(ask: () => void): Promise<void>
}

export function startChrome(bin: string, args: string[]): Chrome {
    const child = spawn(bin, args, { stdio: 'ignore', detached: GROUP })
    // A group of its own does not get the runner's signals: never outlive the run.
    const last = () => kill(child)
    process.once('exit', last)
    return {
        async end(ask) {
            ask()
            if (!(await ended(child))) {
                kill(child)
                await ended(child)
            }
            process.off('exit', last)
        },
    }
}

function running(child: ChildProcess): boolean {
    if (!GROUP) return child.exitCode === null && child.signalCode === null
    try {
        process.kill(-child.pid!, 0)
        return true
    } catch {
        return false
    }
}

async function ended(child: ChildProcess): Promise<boolean> {
    for (let waited = 0; waited < PATIENCE; waited += 100) {
        if (!running(child)) return true
        await pause(100)
    }
    return !running(child)
}

function kill(child: ChildProcess): void {
    if (!GROUP) return void child.kill()
    try {
        process.kill(-child.pid!, 'SIGKILL')
    } catch {
        // Already gone.
    }
}

/**
 * Removes a throwaway profile, trying for a few seconds: Windows holds files a little after a
 * process has gone. What cannot be removed is only a temporary folder, so it is a warning.
 */
export function removeProfile(folder: string): void {
    try {
        rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
    } catch (error) {
        console.warn(`A temporary Chrome profile was left at ${folder}: ${String(error)}`)
    }
}

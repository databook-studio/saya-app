import { describe, expect, it, vi } from 'vitest'
import { LimitError } from '../protocol/errors'
import { ProcessTransport } from './process-transport'

const node = process.execPath
const run = (
    script: string,
    extra: Partial<ConstructorParameters<typeof ProcessTransport>[0]> = {}
) => new ProcessTransport({ command: node, args: ['-e', script], env: {}, ...extra })

const ECHO = `
let buf = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', d => { buf += d; let i
  while ((i = buf.indexOf('\\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1)
    process.stdout.write('echo:' + l + '\\n') } })
process.stdin.on('end', () => process.exit(0))
`

function collect(transport: ProcessTransport) {
    const lines: string[] = []
    transport.onLine(line => lines.push(line))
    const closed = new Promise<Error | undefined>(resolve => transport.onClose(resolve))
    return { lines, closed }
}

describe('ProcessTransport', () => {
    it('round-trips lines and closes cleanly when stdin ends', async () => {
        const transport = run(ECHO)
        const { lines, closed } = collect(transport)
        await transport.send('{"a":1}')
        await transport.send('héllo €')
        await transport.close()
        expect(await closed).toBeUndefined()
        expect(lines).toEqual(['echo:{"a":1}', 'echo:héllo €'])
    })

    it('reassembles a line split across writes, including a multi-byte character', async () => {
        const script = `
const b = Buffer.from('{"t":"€"}\\n'); process.stdout.write(b.subarray(0, 7)); setTimeout(() => { process.stdout.write(b.subarray(7)); process.exit(0) }, 20)`
        const transport = run(script)
        const { lines, closed } = collect(transport)
        await closed
        expect(lines).toEqual(['{"t":"€"}'])
    })

    it('delivers an unterminated last line when the child exits', async () => {
        const transport = run(`process.stdout.write('{"last":true}'); process.exit(0)`)
        const { lines, closed } = collect(transport)
        await closed
        expect(lines).toEqual(['{"last":true}'])
    })

    it('reports a non-zero exit as an error and keeps the stderr tail', async () => {
        const transport = run(`console.error('boom: no key configured'); process.exit(3)`)
        const { closed } = collect(transport)
        const error = await closed
        expect(error?.message).toContain('code 3')
        expect(transport.stderrTail).toContain('no key configured')
    })

    it('keeps only the tail of stderr', async () => {
        const transport = run(`process.stderr.write('x'.repeat(500) + 'END'); process.exit(0)`, {
            stderrTailBytes: 50,
        })
        await collect(transport).closed
        expect(transport.stderrTail.length).toBe(50)
        expect(transport.stderrTail.endsWith('END')).toBe(true)
    })

    it('reports a command that cannot start', async () => {
        const transport = new ProcessTransport({ command: '/no/such/saya-binary', env: {} })
        const error = await collect(transport).closed
        expect(error).toBeInstanceOf(Error)
        await expect(transport.send('x')).rejects.toThrow()
    })

    it('closes with a limit error when the child writes an oversize line', async () => {
        const transport = run(
            `process.stdout.write('x'.repeat(5000) + '\\n'); setInterval(() => {}, 1000)`,
            {
                maxLineBytes: 100,
            }
        )
        expect(await collect(transport).closed).toBeInstanceOf(LimitError)
    })

    it('kills a child that ignores stdin closing after the grace period', async () => {
        const transport = run(`setInterval(() => {}, 1000)`, { killGraceMs: 50 })
        const { closed } = collect(transport)
        await transport.close()
        expect(await closed).toBeUndefined()
        expect(transport.pid).toBeTypeOf('number')
    })

    it('refuses to send after the process ended and passes only the given environment', async () => {
        vi.stubEnv('SAYA_TEST_CANARY', 'ours')
        const transport = run(
            `process.stdout.write(JSON.stringify(Object.keys(process.env)) + '\\n')`,
            {
                env: { ONLY_THIS: '1' },
            }
        )
        const { lines, closed } = collect(transport)
        await closed
        const keys = JSON.parse(lines[0] ?? '[]') as string[]
        expect(keys).toContain('ONLY_THIS')
        expect(keys).not.toContain('SAYA_TEST_CANARY')
        // Windows gives every process a few variables of its own, PATH among them.
        if (process.platform !== 'win32') {
            expect(keys).not.toContain('HOME')
            expect(keys).not.toContain('PATH')
        }
        vi.unstubAllEnvs()
        await expect(transport.send('late')).rejects.toThrow(/closed/)
        await transport.close()
    })
})

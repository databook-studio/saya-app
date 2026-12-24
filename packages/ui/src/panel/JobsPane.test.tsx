import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { JobOutput, JobSummary } from '@saya/acp-client'
import type { JobsApi } from '../state/extensions'
import { JobsPane } from './JobsPane'

const RUNNING: JobSummary = {
    id: 's1:2',
    command: 'npm run dev',
    status: 'running',
    startedAt: '2026-12-13T09:41:02Z',
}
const FAILED: JobSummary = {
    id: 's1:1',
    command: 'make test',
    status: 'exited',
    exitCode: 2,
    startedAt: '2026-12-13T09:40:11Z',
}

const page = (over: Partial<JobOutput> = {}): JobOutput => ({
    text: 'hello\n',
    offset: 0,
    nextOffset: 6,
    totalBytes: 6,
    droppedBytes: 0,
    status: 'exited',
    ...over,
})

function api(over: Partial<JobsApi> = {}): JobsApi {
    return {
        list: vi.fn(async () => [RUNNING, FAILED]),
        output: vi.fn(async () => page()),
        stop: vi.fn(async () => ({ status: 'killed' as const })),
        ...over,
    }
}

const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

describe('JobsPane: the list', () => {
    it('lists each job with its command and how it ended', async () => {
        render(<JobsPane api={api()} visible busy={false} />)
        const list = await screen.findByRole('list', { name: 'Jobs' })
        expect(within(list).getByText('npm run dev')).toBeInTheDocument()
        expect(within(list).getByText('Running')).toBeInTheDocument()
        expect(within(list).getByText('make test')).toBeInTheDocument()
        expect(within(list).getByText('Exited with code 2')).toBeInTheDocument()
    })

    it('says what jobs are when there are none', async () => {
        render(<JobsPane api={api({ list: vi.fn(async () => []) })} visible busy={false} />)
        expect(await screen.findByText(/No jobs in this chat/)).toBeInTheDocument()
    })

    it('shows a failed read as words, not an object', async () => {
        render(
            <JobsPane
                api={api({ list: vi.fn(async () => Promise.reject(new Error('engine gone'))) })}
                visible
                busy={false}
            />
        )
        expect(await screen.findByRole('alert')).toHaveTextContent('engine gone')
    })
})

describe('JobsPane: polling', () => {
    beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: false }))
    afterEach(() => vi.useRealTimers())

    it('asks again at least every 2 s while a job runs', async () => {
        const a = api()
        render(<JobsPane api={a} visible busy={false} />)
        await tick(0)
        expect(a.list).toHaveBeenCalledTimes(1)
        await tick(2000)
        expect(a.list).toHaveBeenCalledTimes(2)
        await tick(2000)
        expect(a.list).toHaveBeenCalledTimes(3)
    })

    it('does not poll while every job has ended and the chat is idle', async () => {
        const a = api({ list: vi.fn(async () => [FAILED]) })
        render(<JobsPane api={a} visible busy={false} />)
        await tick(0)
        await tick(10_000)
        expect(a.list).toHaveBeenCalledTimes(1)
    })

    it('polls while the chat runs a turn, since a job may start', async () => {
        const a = api({ list: vi.fn(async () => []) })
        render(<JobsPane api={a} visible busy />)
        await tick(0)
        await tick(2000)
        expect(a.list).toHaveBeenCalledTimes(2)
    })

    it('does not poll at all while the pane is not visible', async () => {
        const a = api()
        const view = render(<JobsPane api={a} visible={false} busy={false} />)
        await tick(10_000)
        expect(a.list).not.toHaveBeenCalled()
        view.rerender(<JobsPane api={a} visible busy={false} />)
        await tick(0)
        expect(a.list).toHaveBeenCalledTimes(1)
    })
})

describe('JobsPane: output', () => {
    it('opens a job’s output from the start, as plain monospace text without colour codes', async () => {
        const a = api({
            output: vi.fn(async () => page({ text: '\u001b[32mok\u001b[0m\r\ndone\n' })),
        })
        render(<JobsPane api={a} visible busy={false} />)
        await userEvent.click(await screen.findByRole('button', { name: 'Output of make test' }))
        const out = await screen.findByLabelText('Output of make test')
        expect(out).toHaveTextContent('ok done')
        expect(out.textContent).toBe('ok\ndone\n')
        expect(out).toHaveClass('saya-mono')
        expect(a.output).toHaveBeenCalledWith('s1:1', 0)
    })

    it('reads the next page from where the last one ended', async () => {
        const output = vi
            .fn<JobsApi['output']>()
            .mockResolvedValueOnce(page({ text: 'first\n', nextOffset: 6, totalBytes: 12 }))
            .mockResolvedValueOnce(
                page({ text: 'second\n', offset: 6, nextOffset: 13, totalBytes: 13 })
            )
        render(<JobsPane api={api({ output })} visible busy={false} />)
        await userEvent.click(await screen.findByRole('button', { name: 'Output of make test' }))
        await screen.findByText(/first/)
        await userEvent.click(screen.getByRole('button', { name: 'Load more' }))
        await waitFor(() =>
            expect(screen.getByLabelText('Output of make test').textContent).toBe('first\nsecond\n')
        )
        expect(output).toHaveBeenLastCalledWith('s1:1', 6)
        expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
    })

    it('says when the engine no longer has the start of the output', async () => {
        const a = api({ output: vi.fn(async () => page({ droppedBytes: 4096 })) })
        render(<JobsPane api={a} visible busy={false} />)
        await userEvent.click(await screen.findByRole('button', { name: 'Output of make test' }))
        expect(await screen.findByText(/Earlier output is no longer kept/)).toBeInTheDocument()
    })

    it('goes back to the list', async () => {
        render(<JobsPane api={api()} visible busy={false} />)
        await userEvent.click(await screen.findByRole('button', { name: 'Output of make test' }))
        await screen.findByLabelText('Output of make test')
        await userEvent.click(screen.getByRole('button', { name: 'Back to jobs' }))
        expect(await screen.findByRole('list', { name: 'Jobs' })).toBeInTheDocument()
    })
})

describe('JobsPane: following a running job', () => {
    beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
    afterEach(() => vi.useRealTimers())

    it('appends what is new every 2 s while it runs, and stops when it has ended', async () => {
        const output = vi
            .fn<JobsApi['output']>()
            .mockResolvedValueOnce(
                page({ text: 'a\n', nextOffset: 2, totalBytes: 2, status: 'running' })
            )
            .mockResolvedValueOnce(
                page({ text: 'b\n', offset: 2, nextOffset: 4, totalBytes: 4, status: 'running' })
            )
            .mockResolvedValue(
                page({ text: '', offset: 4, nextOffset: 4, totalBytes: 4, status: 'exited' })
            )
        render(<JobsPane api={api({ output })} visible busy={false} />)
        const open = await screen.findByRole('button', { name: 'Output of npm run dev' })
        await act(async () => open.click())
        await tick(0)
        expect(screen.getByLabelText('Output of npm run dev').textContent).toBe('a\n')
        await tick(2000)
        expect(screen.getByLabelText('Output of npm run dev').textContent).toBe('a\nb\n')
        await tick(2000)
        const calls = output.mock.calls.length
        await tick(10_000)
        expect(output.mock.calls.length).toBe(calls)
    })
})

describe('JobsPane: stop', () => {
    it('offers Stop only on a running job, stops it and reads the list again', async () => {
        const a = api()
        render(<JobsPane api={a} visible busy={false} />)
        await screen.findByRole('list', { name: 'Jobs' })
        expect(screen.getAllByRole('button', { name: /^Stop / })).toHaveLength(1)
        await userEvent.click(screen.getByRole('button', { name: 'Stop npm run dev' }))
        expect(a.stop).toHaveBeenCalledWith('s1:2')
        await waitFor(() => expect(a.list).toHaveBeenCalledTimes(2))
    })

    it('shows why a stop failed', async () => {
        const a = api({ stop: vi.fn(async () => Promise.reject(new Error('no such job'))) })
        render(<JobsPane api={a} visible busy={false} />)
        await userEvent.click(await screen.findByRole('button', { name: 'Stop npm run dev' }))
        expect(await screen.findByRole('alert')).toHaveTextContent('no such job')
    })
})

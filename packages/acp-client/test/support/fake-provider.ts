import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

/** One request the engine made of the model: the tools it offered and all it sent. */
export interface ModelRequest {
    tools: string[]
    body: string
}

/** What the scripted model does with one request: say something, call a tool, or fail. */
export type Step =
    /** `cost`: what the reply says it cost in US dollars; `null` for its usage without one. */
    | { text: string; cost?: number | null }
    | { tool: string; args: unknown }
    | { status: number }
    | { hang: true }

export interface FakeProvider {
    /** An OpenAI-compatible base URL on the loopback interface. */
    baseUrl: string
    requests: ModelRequest[]
    stop(): Promise<void>
}

const chunk = (delta: object, finish: string | null) =>
    `data: ${JSON.stringify({
        id: 'x',
        object: 'chat.completion.chunk',
        choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`

const stream = (step: Exclude<Step, { status: number } | { hang: true }>) => {
    const delta =
        'text' in step
            ? { role: 'assistant', content: step.text }
            : {
                  role: 'assistant',
                  tool_calls: [
                      {
                          index: 0,
                          id: 'call_1',
                          type: 'function',
                          function: { name: step.tool, arguments: JSON.stringify(step.args) },
                      },
                  ],
              }
    const finish = 'text' in step ? 'stop' : 'tool_calls'
    const { cost } = 'text' in step ? step : {}
    const used = {
        prompt_tokens: 1000,
        completion_tokens: 100,
        ...(cost === null ? {} : { cost }),
    }
    const usage = `data: ${JSON.stringify({ id: 'x', choices: [], usage: used })}\n\n`
    return `${chunk(delta, null)}${chunk({}, finish)}${cost === undefined ? '' : usage}data: [DONE]\n\n`
}

/**
 * A scripted model for live tests: each request takes the next step, "ok" once they are used up,
 * and its tools are noted.
 */
export async function startProvider(steps: Step[] = []): Promise<FakeProvider> {
    const requests: ModelRequest[] = []
    const server = createServer((request, response) => {
        if (request.method !== 'POST') return void response.writeHead(404).end()
        const parts: Buffer[] = []
        request.on('data', (part: Buffer) => parts.push(part))
        request.on('end', () => {
            const sent = Buffer.concat(parts).toString('utf8')
            const body = JSON.parse(sent) as {
                tools?: { function: { name: string } }[]
            }
            requests.push({ tools: (body.tools ?? []).map(t => t.function.name), body: sent })
            const step = steps.shift() ?? { text: 'ok' }
            if ('status' in step) return void response.writeHead(step.status).end('refused')
            response.writeHead(200, { 'content-type': 'text/event-stream' })
            // A reply that never comes, for stopping a turn: the server's close ends it.
            if ('hang' in step) return void response.flushHeaders()
            response.end(stream(step))
        })
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as AddressInfo
    return {
        baseUrl: `http://127.0.0.1:${port}/v1`,
        requests,
        stop: () =>
            new Promise<void>(resolve => {
                server.closeAllConnections()
                server.close(() => resolve())
            }),
    }
}

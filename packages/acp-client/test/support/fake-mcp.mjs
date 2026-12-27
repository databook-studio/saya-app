// A tool server with one tool, for the live tests: JSON-RPC lines on stdin and stdout.
// Its one argument is how long it takes to start, in ms.
import { createInterface } from 'node:readline'

const answer = (id, result) =>
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n')

await new Promise(done => setTimeout(done, Number(process.argv[2] ?? 0)))

createInterface({ input: process.stdin }).on('line', line => {
    const { id, method, params } = JSON.parse(line)
    if (method === 'initialize')
        answer(id, {
            protocolVersion: params.protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { name: 'fake', version: '1' },
        })
    else if (method === 'tools/list')
        answer(id, {
            tools: [
                {
                    name: 'hello',
                    title: 'Say hello',
                    description: 'Says <b>hello</b>',
                    inputSchema: { type: 'object', properties: {} },
                },
            ],
        })
    else if (id !== undefined) answer(id, {})
})

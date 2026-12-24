import { fakeSetup, INIT, MODES } from './fake-engine'

export const select = (id: string, current: string, values: string[]) => ({
    id,
    name: id,
    category: 'model',
    type: 'select',
    currentValue: current,
    options: values.map(v => ({ value: v, name: v })),
})

const SETUP = { maxModels: 24, maxPlans: 4, maxProblems: 8, probeSeconds: 20, version: 2 }
const v2 = (version: number) => ({
    ...INIT,
    agentCapabilities: {
        ...INIT.agentCapabilities,
        _meta: { saya: { setup: { ...SETUP, version } } },
    },
})

/** An engine with two usable providers; the model list follows the provider. */
export function providerEngine(version = 2) {
    const setup = fakeSetup()
    const lists: Record<string, string[]> = {
        ollama: ['llama3', 'q'],
        anthropic: ['claude-x', 'claude-y'],
    }
    const chosen: Record<string, string> = {}
    let provider = 'ollama'
    const options = () => [
        select('model', chosen[provider] ?? lists[provider]![0]!, lists[provider]!),
        select('provider', provider, ['ollama', 'anthropic']),
    ]
    setup.engine.on('initialize', () => v2(version))
    setup.engine.on('session/new', () => ({
        sessionId: `s${setup.engine.count('session/new')}`,
        modes: MODES,
        configOptions: options(),
    }))
    setup.engine.on('session/set_config_option', p => {
        if (p.configId === 'provider') provider = p.value as string
        if (p.configId === 'model') chosen[provider] = p.value as string
        return { configOptions: options() }
    })
    return { ...setup, lists }
}

import type {
    AcpClient,
    ContextItem,
    PhaseRole,
    ProfileChanges,
    PromptBlock,
    RewindScope,
    RoleChanges,
    TeamControlAction,
} from '../../src'
import type { JsonRpcConnection } from '../../src/connection'

type Params = Record<string, unknown>
type Driver = (client: AcpClient, params: Params) => Promise<unknown>

const text = (params: Params, key: string): string => {
    const value = params[key]
    if (typeof value !== 'string') throw new Error(`transcript param ${key} is not a string`)
    return value
}

const sayaContext = (params: Params): ContextItem[] | undefined => {
    const meta = params._meta as { saya?: { context?: ContextItem[] } } | undefined
    return meta?.saya?.context
}

/**
 * Sends a `_saya/*` request with the recorded params. The typed client methods for these live
 * with the features that use them; the replay only needs the wire frame, so it goes through the
 * connection directly (the client has no public raw call, and should not get one).
 */
const raw =
    (method: string): Driver =>
    (client, params) =>
        (client as unknown as { conn: JsonRpcConnection }).conn.request(method, params, {
            timeoutMs: 2000,
        })

/**
 * How each recorded client request or notification maps onto the typed API. The client
 * builds its own frame from these arguments; the harness compares it to the recording.
 * A transcript that uses a method with no driver here fails loudly: add the driver.
 */
export const DRIVERS: Readonly<Record<string, Driver>> = {
    initialize: client => client.initialize(),
    'session/new': (client, p) => client.newSession({ cwd: text(p, 'cwd') }),
    'session/load': (client, p) =>
        client.loadSession({ sessionId: text(p, 'sessionId'), cwd: text(p, 'cwd') }),
    'session/list': (client, p) =>
        client.listSessions(typeof p.cwd === 'string' ? { cwd: p.cwd } : {}),
    'session/close': (client, p) => client.closeSession(text(p, 'sessionId')),
    'session/prompt': (client, p) => {
        const context = sayaContext(p)
        return client.prompt(
            text(p, 'sessionId'),
            p.prompt as PromptBlock[],
            context ? { context } : {}
        )
    },
    'session/cancel': (client, p) => client.cancel(text(p, 'sessionId')),
    'session/set_config_option': (client, p) =>
        client.setConfigOption(text(p, 'sessionId'), text(p, 'configId'), text(p, 'value')),
    // The d1/d2 recordings leave `sessionDetails` out of the capabilities, so the typed call
    // (which requires it) cannot run there; the wire frame is the same.
    '_saya/sessionDetails': (client, p) =>
        client.capabilities?.saya.sessionDetails
            ? client.sessionDetails(text(p, 'sessionId'))
            : raw('_saya/sessionDetails')(client, p),
    '_saya/forkSession': (client, p) =>
        client.saya.forkSession(
            text(p, 'sessionId'),
            typeof p.messageId === 'string' ? p.messageId : undefined
        ),
    '_saya/rewind': (client, p) =>
        client.saya.rewind({
            sessionId: text(p, 'sessionId'),
            messageId: text(p, 'messageId'),
            scope: text(p, 'scope') as RewindScope,
            dryRun: p.dryRun === true,
        }),
    '_saya/memory/forget': raw('_saya/memory/forget'),
    '_saya/grants/list': raw('_saya/grants/list'),
    '_saya/grants/remove': raw('_saya/grants/remove'),
    '_saya/jobs/list': raw('_saya/jobs/list'),
    '_saya/jobs/output': raw('_saya/jobs/output'),
    '_saya/jobs/stop': raw('_saya/jobs/stop'),
    '_saya/mcp/setEnabled': raw('_saya/mcp/setEnabled'),
    '_saya/setup/status': client => client.saya.setup.status(),
    '_saya/setup/providers': client => client.saya.setup.providers(),
    '_saya/setup/plan': (client, p) =>
        client.saya.setup.plan({
            ...(typeof p.provider === 'string' ? { provider: p.provider } : {}),
            ...(typeof p.model === 'string' ? { model: p.model } : {}),
            ...(typeof p.baseUrl === 'string' ? { baseUrl: p.baseUrl } : {}),
            ...(typeof p.keyName === 'string' ? { keyName: p.keyName } : {}),
            ...(p.settings ? { settings: p.settings as Record<string, never> } : {}),
            ...(p.cloud ? { cloud: p.cloud as Record<string, string> } : {}),
            ...(p.profiles ? { profiles: p.profiles as ProfileChanges } : {}),
            ...(p.roles ? { roles: p.roles as RoleChanges } : {}),
        }),
    '_saya/setup/apply': (client, p) => client.saya.setup.apply(text(p, 'planId')),
    '_saya/setup/probe': client => client.saya.setup.probe(),
    '_saya/setup/models': (client, p) =>
        client.saya.setup.models({
            provider: text(p, 'provider'),
            ...(typeof p.baseUrl === 'string' ? { baseUrl: p.baseUrl } : {}),
            ...(typeof p.keyName === 'string' ? { keyName: p.keyName } : {}),
            ...(typeof p.refresh === 'boolean' ? { refresh: p.refresh } : {}),
        }),
    '_saya/setup/local': (client, p) =>
        client.saya.setup.local(Array.isArray(p.hosts) ? (p.hosts as string[]) : undefined),
    '_saya/setup/check': (client, p) =>
        client.saya.setup.check({
            provider: text(p, 'provider'),
            model: text(p, 'model'),
            ...(typeof p.baseUrl === 'string' ? { baseUrl: p.baseUrl } : {}),
            ...(typeof p.keyName === 'string' ? { keyName: p.keyName } : {}),
            ...(p.cloud ? { cloud: p.cloud as Record<string, string> } : {}),
        }),
    '_saya/setup/settings': client => client.saya.setup.settings(),
    '_saya/setup/profiles': client => client.saya.setup.profiles(),
    '_saya/session/phaseModels': (client, p) => client.saya.phaseModels(text(p, 'sessionId')),
    '_saya/session/setPhaseModel': (client, p) =>
        client.saya.setPhaseModel(
            text(p, 'sessionId'),
            text(p, 'phase') as PhaseRole,
            typeof p.profile === 'string' ? p.profile : null
        ),
    '_saya/team/list': (client, p) => client.saya.team.list(text(p, 'sessionId')),
    '_saya/team/messages': (client, p) =>
        client.saya.team.messages(
            text(p, 'sessionId'),
            typeof p.limit === 'number' ? p.limit : undefined
        ),
    '_saya/team/send': (client, p) =>
        client.saya.team.send(text(p, 'sessionId'), text(p, 'workerId'), text(p, 'text')),
    '_saya/team/control': (client, p) =>
        client.saya.team.control(
            text(p, 'sessionId'),
            text(p, 'workerId'),
            text(p, 'action') as TeamControlAction
        ),
    '_saya/team/review': (client, p) =>
        client.saya.team.review(text(p, 'sessionId'), text(p, 'workerId')),
    '_saya/team/apply': (client, p) =>
        client.saya.team.apply(text(p, 'sessionId'), text(p, 'workerId')),
    'session/set_mode': (client, p) => client.setMode(text(p, 'sessionId'), text(p, 'modeId')),
}

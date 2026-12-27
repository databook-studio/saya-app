import type {
    ModelFacts,
    ProviderGroup,
    ProviderKind,
    ProviderPreset,
    SetupModels,
} from '@saya/acp-client'
import { providerName } from '../utils/provider-name'

/** Where a provider is offered: the usual ones, the ones on this computer, then all the rest. */
export type Shelf = 'popular' | 'local' | 'all'

export const SHELVES: readonly { id: Shelf; title: string }[] = [
    { id: 'popular', title: 'Popular' },
    { id: 'local', title: 'On this computer' },
    { id: 'all', title: 'All providers' },
]

export function shelfOf(p: ProviderPreset): Shelf {
    if (kindOf(p) === 'local') return 'local'
    return groupOf(p) === 'popular' ? 'popular' : 'all'
}

const ORDER = { popular: 0, local: 1, hosted: 2, cloud: 3, custom: 4 }

/** Within a shelf: hosted services, then company clouds, then an address of one's own. */
export const shelved = (list: readonly ProviderPreset[], shelf: Shelf): ProviderPreset[] =>
    list.filter(p => shelfOf(p) === shelf).sort((a, b) => ORDER[groupOf(a)] - ORDER[groupOf(b)])

/** One line on what connecting it asks for. */
export const needOf = (p: ProviderPreset): string =>
    ({
        key: 'API key',
        local: 'Runs on this computer',
        compatible: 'Your own address',
        cloud: 'Company sign-in',
    })[kindOf(p)]

const POPULAR = new Set(['openai', 'anthropic', 'gemini', 'openrouter', 'ollama'])
const CLOUD = new Set(['azure', 'vertex', 'bedrock'])

/** A v1 engine sends no group or kind: work them out from the id, as the engine's own list does. */
export function groupOf(p: ProviderPreset): ProviderGroup {
    if (p.group) return p.group
    if (POPULAR.has(p.id)) return 'popular'
    if (p.id === 'openai_compatible') return 'custom'
    return CLOUD.has(p.id) ? 'cloud' : 'hosted'
}

export function kindOf(p: ProviderPreset): ProviderKind {
    if (p.kind) return p.kind
    if (p.id === 'ollama') return 'local'
    if (p.id === 'openai_compatible') return 'compatible'
    return CLOUD.has(p.id) ? 'cloud' : 'key'
}

/** The engine names some presets by their bare id; those are spelled out. */
export const named = (list: ProviderPreset[]): ProviderPreset[] =>
    list.map(p => ({
        ...p,
        name: p.id === 'openai_compatible' ? 'OpenAI-compatible service' : providerName(p.name),
    }))

/** What the engine says on a first run, which the setup screen already says itself. */
const NOTHING_SET = 'no AI provider is configured yet'

/**
 * The engine's problems worth showing, as sentences. A first word with a dot or underscore is a
 * setting's name and keeps its spelling.
 */
export const shownProblems = (problems: readonly string[]): string[] =>
    problems
        .filter(p => p !== NOTHING_SET)
        .map(p => (/^[a-z]+(\s|$)/.test(p) ? p[0]!.toUpperCase() + p.slice(1) : p))

/** The key is optional for a local runtime or a gateway that needs none. */
export const keyOptional = (p: ProviderPreset): boolean =>
    p.keyOptional ?? (p.id === 'ollama' || p.id === 'openai_compatible')

export interface Badge {
    label: string
    tone: 'success' | 'info' | 'neutral'
}

/**
 * One state per provider, strongest first. A v1 engine says nothing about keys, so only the
 * active provider is badged there.
 */
export function badgeOf(p: ProviderPreset, activeId: string | undefined): Badge | undefined {
    const c = p.connection
    if (c?.active || (activeId !== undefined && p.id === activeId))
        return { label: 'In use', tone: 'success' }
    if (!c) return undefined
    if (c.keyStored) return { label: 'Connected', tone: 'info' }
    if (c.envKey) return { label: 'Key found', tone: 'info' }
    return { label: 'Not set', tone: 'neutral' }
}

/** Providers whose name or id contains the text, ignoring case. */
export function matching(providers: readonly ProviderPreset[], query: string): ProviderPreset[] {
    const q = query.trim().toLowerCase()
    return q === ''
        ? [...providers]
        : providers.filter(p => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q))
}

const compact = (n: number): string =>
    n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : `${Math.round(n / 1000)}k`

const dollars = (n: number): string => `$${+n.toFixed(4)}`

/** The facts a model row shows, in a fixed order; only what is known and true. */
export function factBadges(m: ModelFacts): string[] {
    const out: string[] = []
    if (m.chat === false) out.push('cannot chat')
    if (m.contextWindow !== undefined) out.push(`${compact(m.contextWindow)} context`)
    if (m.images) out.push('Vision')
    if (m.tools) out.push('Tools')
    if (m.reasoning) out.push('Reasoning')
    if (m.price)
        out.push(`${dollars(m.price.input)} in / ${dollars(m.price.output)} out per million tokens`)
    return out
}

/** What a model row says under its name: only what is known, in one line. */
export function factLine(m: ModelFacts): string {
    const out: string[] = []
    if (m.chat === false) out.push('cannot chat')
    if (m.contextWindow !== undefined) out.push(`${compact(m.contextWindow)} context`)
    if (m.images) out.push('reads images')
    if (m.tools === false) out.push('no tools')
    if (m.price)
        out.push(`${dollars(m.price.input)} in / ${dollars(m.price.output)} out per million tokens`)
    return out.join(', ')
}

/** "Fetched just now" or how long ago; the built-in list says so instead. */
export function sourceLine(models: SetupModels, now = Date.now()): string {
    if (!models.live) return 'From the built-in list'
    const at = models.fetchedAt ? Date.parse(models.fetchedAt) : NaN
    const minutes = Number.isNaN(at) ? 0 : Math.max(0, Math.floor((now - at) / 60_000))
    if (minutes < 1) return 'Fetched just now'
    return minutes < 60 ? `Fetched ${minutes} min ago` : `Fetched ${Math.floor(minutes / 60)} h ago`
}

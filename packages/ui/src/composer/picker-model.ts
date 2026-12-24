import { providerName } from '../utils/provider-name'
import type { ChoiceFacts, ModelFacts, SetupModels } from '@saya/acp-client'
import { factBadges } from '../providers/model'
import type { SelectOption } from '../state/modes'

/** What the picker knows of a provider's models: loading, not available, or the engine's list. */
export type Facts = Record<string, SetupModels | 'loading' | null | undefined>

export interface PickerRow {
    /** `provider/model`: how favourites and hidden models are remembered. */
    key: string
    provider: string
    id: string
    label: string
    badges: string[]
    current: boolean
    favourite: boolean
    hidden: boolean
    /** A configured profile rather than a model: no favourite or hide, and never a provider switch. */
    kind?: 'profile'
}

export interface PickerGroup {
    provider: string
    name: string
    current: boolean
    status: 'ready' | 'loading' | 'none'
    rows: PickerRow[]
}

/** The group id of the Profiles section. */
export const PROFILES = 'profile'

export const modelKey = (provider: string, id: string): string => `${provider}/${id}`

type Input = {
    /** The session's own model option: its provider's models. */
    model: SelectOption
    /** Present only when the chat can switch provider. */
    provider: SelectOption | undefined
    /** The `profile` option: the configured profiles, when the engine offers any. */
    profile?: SelectOption | undefined
    facts: Facts
    /** Absent (empty): the option's own current value, or no provider known. */
    currentProvider: string
    favourites: ReadonlySet<string>
    hidden: ReadonlySet<string>
    showHidden: boolean
    query: string
}

const byId = (list: SetupModels | 'loading' | null | undefined): Map<string, ModelFacts> =>
    new Map(typeof list === 'object' && list !== null ? list.models.map(m => [m.id, m]) : [])

/** The engine's own facts on a choice, drawn the way the setup listing's are. */
function choiceBadges(id: string, f: ChoiceFacts | undefined): string[] {
    if (!f) return []
    const price =
        f.priceIn !== undefined && f.priceOut !== undefined
            ? { price: { input: f.priceIn, output: f.priceOut } }
            : {}
    return factBadges({
        id,
        source: 'live',
        ...(f.chat === false ? { chat: false as const } : {}),
        ...(f.contextWindow !== undefined ? { contextWindow: f.contextWindow } : {}),
        ...(f.reasoning !== undefined ? { reasoning: f.reasoning } : {}),
        ...price,
    })
}

function profileGroup(profile: SelectOption, query: string): PickerGroup {
    const rows = profile.options
        .filter(o => query === '' || `${o.value} ${o.name} profiles`.toLowerCase().includes(query))
        .map((o): PickerRow => ({
            key: modelKey(PROFILES, o.value),
            provider: PROFILES,
            id: o.value,
            label: o.name,
            badges: [],
            current: o.value === profile.currentValue,
            favourite: false,
            hidden: false,
            kind: 'profile',
        }))
    return { provider: PROFILES, name: 'Profiles', current: false, status: 'ready', rows }
}

/**
 * The picker's groups: profiles first when offered, then the session's provider (its own model list, facts merged in), then
 * each other provider the chat can switch to (the engine's list for it). Favourites come first in
 * a group; hidden models and groups with nothing left to show are dropped.
 */
export function buildGroups(input: Input): PickerGroup[] {
    const { model, provider, profile, facts, favourites, hidden, showHidden } = input
    const query = input.query.trim().toLowerCase()
    const current = input.currentProvider || provider?.currentValue || ''
    const names = new Map(provider?.options.map(o => [o.value, o.name]) ?? [])
    const ids = [current, ...(provider?.options.map(o => o.value) ?? []).filter(v => v !== current)]

    const groups = ids.map((id): PickerGroup => {
        const own = id === current
        const name = providerName(names.get(id) ?? (own ? 'Models' : id))
        const known = facts[id]
        const rawRows: Array<{
            id: string
            label: string
            facts: ModelFacts | undefined
            own?: ChoiceFacts | undefined
        }> = own
            ? model.options.map(o => ({
                  id: o.value,
                  label: o.name,
                  facts: byId(known).get(o.value),
                  own: o.facts,
              }))
            : typeof known === 'object' && known !== null
              ? known.models.map(m => ({ id: m.id, label: m.id, facts: m }))
              : []
        const rows = rawRows
            // What cannot chat is not offered; the one already chosen stays, marked.
            .filter(
                r =>
                    (own && r.id === model.currentValue) ||
                    (r.facts?.chat !== false && r.own?.chat !== false)
            )
            .map((r): PickerRow => {
                const key = modelKey(id, r.id)
                return {
                    key,
                    provider: id,
                    id: r.id,
                    label: r.label,
                    badges: r.facts
                        ? factBadges({
                              ...r.facts,
                              ...(r.own?.chat === false ? { chat: r.own.chat } : {}),
                          })
                        : choiceBadges(r.id, r.own),
                    current: own && r.id === model.currentValue,
                    favourite: favourites.has(key),
                    hidden: hidden.has(key),
                }
            })
            .filter(r => r.current || showHidden || !r.hidden)
            .filter(
                r =>
                    query === '' ||
                    r.id.toLowerCase().includes(query) ||
                    r.label.toLowerCase().includes(query) ||
                    name.toLowerCase().includes(query)
            )
        rows.sort((a, b) => Number(b.favourite) - Number(a.favourite))
        const status =
            own || (typeof known === 'object' && known !== null)
                ? 'ready'
                : known === 'loading' || known === undefined
                  ? 'loading'
                  : 'none'
        return { provider: id, name, current: own, status, rows }
    })
    const all =
        profile && profile.options.length > 0 ? [profileGroup(profile, query), ...groups] : groups
    return all.filter(g => query === '' || g.rows.length > 0)
}

/** Every row, in the order the groups draw them: what the arrow keys move through. */
export const selectable = (groups: readonly PickerGroup[]): PickerRow[] =>
    groups.flatMap(g => g.rows)

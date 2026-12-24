import type { EscalationWhen, ProfilesInfo, RoleChanges, SetupPlanRequest } from '@saya/acp-client'

/** The most models the fallback list may hold. */
export const MAX_FALLBACK = 4
/** What a fallback entry says for the chat's own model. */
export const MAIN_MODEL = 'orchestrator'

export interface ReviewDraft {
    /** A profile name; empty: reviews use the building model. */
    review: string
    /** A profile name; empty: no stronger model. */
    escalate: string
    fallback: string[]
    /** Review after a turn that changed files. */
    auto: boolean
    when: EscalationWhen
}

/** What the engine reports now; a config that sets none asks before switching. */
export const draftOf = (info: ProfilesInfo): ReviewDraft => ({
    review: info.roles.review?.profile ?? '',
    escalate: info.roles.escalate?.profile ?? '',
    fallback: info.fallback?.profiles ?? [],
    auto: info.reviewAuto?.value === 'after_changes',
    when: info.escalateWhen?.value ?? 'ask',
})

const same = (a: readonly string[], b: readonly string[]) =>
    a.length === b.length && a.every((v, i) => v === b[i])

/** Only what differs from what is set; an empty choice removes a role, an empty list the whole key. */
export function reviewRequest(info: ProfilesInfo, draft: ReviewDraft): SetupPlanRequest {
    const before = draftOf(info)
    const roles: RoleChanges = {}
    if (draft.review !== before.review) roles.review = draft.review === '' ? null : draft.review
    if (draft.escalate !== before.escalate)
        roles.escalate = draft.escalate === '' ? null : draft.escalate
    if (!same(draft.fallback, before.fallback))
        roles.fallback = draft.fallback.length === 0 ? null : draft.fallback
    return {
        ...(Object.keys(roles).length > 0 ? { roles } : {}),
        ...(draft.auto !== before.auto
            ? { review: { auto: draft.auto ? ('after_changes' as const) : ('off' as const) } }
            : {}),
        ...(draft.when !== before.when ? { escalation: { when: draft.when } } : {}),
    }
}

export const addFallback = (list: readonly string[], name: string): string[] =>
    list.includes(name) || list.length >= MAX_FALLBACK ? [...list] : [...list, name]

/** Moves one entry by `by` places; at either end it stays. */
export function moveFallback(list: readonly string[], index: number, by: -1 | 1): string[] {
    const to = index + by
    if (to < 0 || to >= list.length) return [...list]
    const next = [...list]
    ;[next[index], next[to]] = [next[to]!, next[index]!]
    return next
}

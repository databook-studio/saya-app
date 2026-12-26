import type { ProviderPreset, SetupStatus } from '@saya/acp-client'
import { validBaseUrl } from '../setup/key-name'
import { kindOf } from './model'
import type { Choice } from './types'

/** What the person called the service at their own address. The engine never sees the name. */
export interface OwnService {
    name: string
    baseUrl: string
}

const MAX_NAME = 80
const MAX_ADDRESS = 2000

/** The part of an address the engine tells back: no query, no slash at its end. */
function plainAddress(address: string): string | undefined {
    if (!validBaseUrl(address)) return undefined
    const { origin, pathname } = new URL(address)
    return `${origin}${pathname.replace(/\/+$/, '')}`
}

/** A saved one, when it is well formed. */
export function cleanService(raw: unknown): OwnService | undefined {
    const { name, baseUrl } = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<
        string,
        unknown
    >
    if (typeof name !== 'string' || typeof baseUrl !== 'string') return undefined
    const address = baseUrl.length <= MAX_ADDRESS ? plainAddress(baseUrl) : undefined
    const said = name.trim().slice(0, MAX_NAME)
    return said && address ? { name: said, baseUrl: address } : undefined
}

/** What to remember of a choice that was saved; nothing when it was given no name. */
export const serviceOf = (choice: Choice): OwnService | undefined =>
    cleanService({ name: choice.label, baseUrl: choice.baseUrl })

/** The name of the service in use, while it is at the address that was named. */
export function ownName(
    service: OwnService | undefined,
    status: SetupStatus | undefined
): string | undefined {
    const address = status?.baseUrl && plainAddress(status.baseUrl)
    return service && address === service.baseUrl ? service.name : undefined
}

/** The providers with the person's own name on the service that has one. */
export function withOwnName(
    list: readonly ProviderPreset[],
    name: string | undefined
): ProviderPreset[] {
    return list.map(p => (name && kindOf(p) === 'compatible' ? { ...p, name } : p))
}

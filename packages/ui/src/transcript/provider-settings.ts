import type { LimitKind } from '@saya/acp-client'
import { createContext } from 'react'

/** Opens Settings on the provider page. Absent where the app has no such page. */
export const ProviderSettingsContext = createContext<(() => void) | undefined>(undefined)

/** Set only while no model provider is set up: opens the place to set one up. */
export const ProviderNeededContext = createContext<(() => void) | undefined>(undefined)

/** Opens Settings on the MCP page. */
export const McpSettingsContext = createContext<(() => void) | undefined>(undefined)

/** What the Spending page opens on: a limit's box, or the price of a model. */
export type SpendingTarget = { limit: LimitKind } | { model: string }

/** Opens Settings on the Spending page. Absent where the engine has no spending limits. */
export const SpendingSettingsContext = createContext<
    ((target?: SpendingTarget) => void) | undefined
>(undefined)

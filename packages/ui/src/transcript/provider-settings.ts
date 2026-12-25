import { createContext } from 'react'

/** Opens Settings on the provider page. Absent where the app has no such page. */
export const ProviderSettingsContext = createContext<(() => void) | undefined>(undefined)

/** Set only while no model provider is set up: opens the place to set one up. */
export const ProviderNeededContext = createContext<(() => void) | undefined>(undefined)

/** Opens Settings on the MCP page. */
export const McpSettingsContext = createContext<(() => void) | undefined>(undefined)

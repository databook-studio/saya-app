import { render } from '@testing-library/react'
import { vi } from 'vitest'
import { Detail } from '../src/providers/Detail'
import type { SetupApi } from '../src/setup/types'
import { fakeKeys, preset, v2Api } from './providers-fakes'

export interface DetailOptions {
    id?: string
    api?: SetupApi
    keys?: ReturnType<typeof fakeKeys> | { store: never; remove: never }
    prefill?: { baseUrl?: string; model?: string }
    activeModel?: string
    /** Present: the page offers "Save as profile…" and calls this with the choice. */
    onSaveAsProfile?: ReturnType<typeof vi.fn>
}

/** The provider detail page over a fake engine and key store. */
export function mountDetail(options: DetailOptions = {}) {
    const api = options.api ?? v2Api()
    const keys = (options.keys as ReturnType<typeof fakeKeys> | undefined) ?? fakeKeys()
    const handlers = { onBack: vi.fn(), onUse: vi.fn(), onKeysChanged: vi.fn() }
    const view = render(
        <Detail
            api={api}
            keys={keys}
            provider={preset(options.id ?? 'mistral')}
            prefill={options.prefill}
            activeModel={options.activeModel}
            onSaveAsProfile={options.onSaveAsProfile}
            {...handlers}
        />
    )
    return { ...view, api, keys, ...handlers }
}

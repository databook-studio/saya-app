import type { EngineFeatures } from '../src/state/types'

/** Everything the plain protocol offers, and none of SAYA's extensions. */
export const FEATURES: EngineFeatures = {
    list: true,
    load: true,
    close: true,
    image: true,
    jobs: false,
    mcp: false,
    grants: false,
    memory: false,
    skills: false,
    search: false,
    instructions: false,
}

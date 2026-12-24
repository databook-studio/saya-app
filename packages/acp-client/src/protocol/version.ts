/**
 * The ACP protocol versions this app speaks. One constant, shared by the app and the replay
 * tests. The engine answers a single version; outside this range the app refuses to run.
 */
export const SUPPORTED_ACP_RANGE = { min: 1, max: 1 } as const

export const isSupportedVersion = (version: number): boolean =>
    Number.isInteger(version) &&
    version >= SUPPORTED_ACP_RANGE.min &&
    version <= SUPPORTED_ACP_RANGE.max

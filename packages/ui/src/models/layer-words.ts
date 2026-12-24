import type { SettingLayer } from '@saya/acp-client'
import { LAYER_TEXT } from '../providers/advanced-model'

/** Who set a value, in words; nothing for the person's own settings. */
export function layerWords(layer: string): string | undefined {
    if (layer === 'user') return undefined
    if (layer === 'project') return 'Shared by this project'
    return `Set by ${LAYER_TEXT[layer as SettingLayer] ?? layer}`
}

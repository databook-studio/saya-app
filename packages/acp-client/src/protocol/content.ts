import { Reader, type Obj } from './guards'

/** A block of content as the engine sends it. Unknown block types are kept raw. */
export type ContentBlock =
    | { type: 'text'; text: string }
    | { type: 'image'; data: string; mimeType: string; uri?: string }
    | { type: 'audio'; data: string; mimeType: string }
    | {
          type: 'resource_link'
          uri: string
          name: string
          title?: string
          description?: string
          mimeType?: string
          size?: number
      }
    | {
          type: 'resource'
          resource: { uri: string; text?: string; blob?: string; mimeType?: string }
      }
    | { type: 'unknown'; raw: unknown }

/** A block the app may put in a prompt. Audio is refused by the engine and not offered. */
export type PromptBlock = Extract<
    ContentBlock,
    { type: 'text' | 'image' | 'resource_link' | 'resource' }
>

export type ToolKind =
    | 'read'
    | 'edit'
    | 'delete'
    | 'move'
    | 'search'
    | 'execute'
    | 'think'
    | 'fetch'
    | 'switch_mode'
    | 'other'
export type ToolStatus = 'pending' | 'in_progress' | 'completed' | 'failed'

export type ToolContent =
    | { type: 'content'; content: ContentBlock }
    | { type: 'diff'; path: string; oldText: string | null; newText: string }
    | { type: 'terminal'; terminalId: string }
    | { type: 'unknown'; raw: unknown }

export interface ToolLocation {
    path: string
    line?: number
}

export const TOOL_KINDS: readonly ToolKind[] = [
    'read',
    'edit',
    'delete',
    'move',
    'search',
    'execute',
    'think',
    'fetch',
    'switch_mode',
    'other',
]
export const TOOL_STATUSES: readonly ToolStatus[] = [
    'pending',
    'in_progress',
    'completed',
    'failed',
]

export function parseContentBlock(r: Reader, value: unknown, path: string): ContentBlock {
    const o = r.obj(value, path)
    switch (r.str(o, 'type', path)) {
        case 'text':
            return { type: 'text', text: r.str(o, 'text', path) }
        case 'image': {
            const block: ContentBlock = {
                type: 'image',
                data: r.str(o, 'data', path),
                mimeType: r.str(o, 'mimeType', path),
            }
            const uri = r.optStr(o, 'uri', path)
            if (uri !== undefined) block.uri = uri
            return block
        }
        case 'audio':
            return {
                type: 'audio',
                data: r.str(o, 'data', path),
                mimeType: r.str(o, 'mimeType', path),
            }
        case 'resource_link':
            return resourceLink(r, o, path)
        case 'resource': {
            const res = r.obj(o.resource, `${path}.resource`)
            const resource: { uri: string; text?: string; blob?: string; mimeType?: string } = {
                uri: r.str(res, 'uri', `${path}.resource`),
            }
            const text = r.optStr(res, 'text', `${path}.resource`)
            const blob = r.optStr(res, 'blob', `${path}.resource`)
            const mimeType = r.optStr(res, 'mimeType', `${path}.resource`)
            if (text !== undefined) resource.text = text
            if (blob !== undefined) resource.blob = blob
            if (mimeType !== undefined) resource.mimeType = mimeType
            return { type: 'resource', resource }
        }
        default:
            return { type: 'unknown', raw: value }
    }
}

function resourceLink(r: Reader, o: Obj, path: string): ContentBlock {
    const block: Extract<ContentBlock, { type: 'resource_link' }> = {
        type: 'resource_link',
        uri: r.str(o, 'uri', path),
        name: r.str(o, 'name', path),
    }
    const title = r.optStr(o, 'title', path)
    const description = r.optStr(o, 'description', path)
    const mimeType = r.optStr(o, 'mimeType', path)
    const size = r.optNum(o, 'size', path)
    if (title !== undefined) block.title = title
    if (description !== undefined) block.description = description
    if (mimeType !== undefined) block.mimeType = mimeType
    if (size !== undefined) block.size = size
    return block
}

export function parseToolContent(r: Reader, value: unknown, path: string): ToolContent {
    const o = r.obj(value, path)
    switch (r.str(o, 'type', path)) {
        case 'content':
            return { type: 'content', content: parseContentBlock(r, o.content, `${path}.content`) }
        case 'diff': {
            const old = o.oldText
            if (old !== null && old !== undefined && typeof old !== 'string') {
                r.fail(`${path}.oldText`, 'a string or null')
            }
            return {
                type: 'diff',
                path: r.str(o, 'path', path),
                oldText: typeof old === 'string' ? old : null,
                newText: r.str(o, 'newText', path),
            }
        }
        case 'terminal':
            return { type: 'terminal', terminalId: r.str(o, 'terminalId', path) }
        default:
            return { type: 'unknown', raw: value }
    }
}

export function parseLocations(
    r: Reader,
    value: unknown[] | undefined,
    path: string
): ToolLocation[] | undefined {
    return value?.map((item, i) => {
        const o = r.obj(item, `${path}[${i}]`)
        const line = r.optNum(o, 'line', `${path}[${i}]`)
        const location: ToolLocation = { path: r.str(o, 'path', `${path}[${i}]`) }
        if (line !== undefined) location.line = line
        return location
    })
}

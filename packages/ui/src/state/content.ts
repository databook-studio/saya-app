import type { ContentBlock, ToolContent } from '@saya/acp-client'

/** Plain text for a content block. Nothing here is ever rendered as HTML. */
export function blockText(block: ContentBlock): string {
    switch (block.type) {
        case 'text':
            return block.text
        case 'resource_link':
            return block.title ?? block.name
        case 'resource':
            return block.resource.text ?? block.resource.uri
        case 'image':
            return 'Image (not shown)'
        case 'audio':
            return 'Audio (not shown)'
        case 'unknown':
            return ''
    }
}

/** The text output of a tool call, one entry per piece of text-like content. */
export function toolOutputText(content: readonly ToolContent[]): string {
    const parts: string[] = []
    for (const item of content) {
        if (item.type === 'content') {
            const text = blockText(item.content)
            if (text) parts.push(text)
        } else if (item.type === 'terminal') parts.push('Terminal output is not available here.')
    }
    return parts.join('\n')
}

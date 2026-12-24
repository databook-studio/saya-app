import {
    Activity,
    Boxes,
    Brain,
    FileText,
    Info,
    Keyboard,
    MessagesSquare,
    Plug,
    Server,
    ShieldCheck,
    SlidersHorizontal,
    Webhook,
    type LucideIcon,
} from 'lucide-react'
import type { ChatPages } from './chat-pages'

export type Section =
    | 'General'
    | 'Chats'
    | 'Shortcuts'
    | 'Providers'
    | 'Models'
    | 'Instructions'
    | 'Memory'
    | 'Permissions'
    | 'MCP servers'
    | 'Hooks'
    | 'Engine'
    | 'About'

export const ICONS: Record<Section, LucideIcon> = {
    General: SlidersHorizontal,
    Chats: MessagesSquare,
    Shortcuts: Keyboard,
    Providers: Plug,
    Models: Boxes,
    Instructions: FileText,
    Memory: Brain,
    Permissions: ShieldCheck,
    'MCP servers': Server,
    Hooks: Webhook,
    Engine: Activity,
    About: Info,
}

export interface SectionGroup {
    title: string
    sections: Section[]
}

type Offered = { pages: ChatPages; providers: boolean; models: boolean; bypass: boolean }

/** The pages in groups; the per-chat ones exist only when the engine offers them. */
export function sectionGroups({ pages, providers, models, bypass }: Offered): SectionGroup[] {
    const only = (condition: unknown, name: Section): Section[] => (condition ? [name] : [])
    const groups: SectionGroup[] = [
        { title: 'App', sections: ['General', 'Chats', 'Shortcuts'] },
        { title: 'AI', sections: [...only(providers, 'Providers'), ...only(models, 'Models')] },
        {
            title: 'Agent',
            sections: [
                ...only(pages.instructions, 'Instructions'),
                ...only(pages.memory, 'Memory'),
                ...only(pages.grants || bypass, 'Permissions'),
                ...only(pages.mcp, 'MCP servers'),
                ...only((pages.details?.hooks?.length ?? 0) > 0, 'Hooks'),
            ],
        },
        { title: 'About', sections: ['Engine', 'About'] },
    ]
    return groups.filter(g => g.sections.length > 0)
}

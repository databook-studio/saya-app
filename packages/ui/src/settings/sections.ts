import {
    Activity,
    Boxes,
    Brain,
    CircleDollarSign,
    FileText,
    Info,
    Keyboard,
    MessagesSquare,
    Plug,
    Search,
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
    | 'Spending'
    | 'Instructions'
    | 'Memory'
    | 'Permissions'
    | 'MCP servers'
    | 'Web search'
    | 'Hooks'
    | 'Engine'
    | 'About'

export const ICONS: Record<Section, LucideIcon> = {
    General: SlidersHorizontal,
    Chats: MessagesSquare,
    Shortcuts: Keyboard,
    Providers: Plug,
    Models: Boxes,
    Spending: CircleDollarSign,
    Instructions: FileText,
    Memory: Brain,
    Permissions: ShieldCheck,
    'MCP servers': Server,
    'Web search': Search,
    Hooks: Webhook,
    Engine: Activity,
    About: Info,
}

export interface SectionGroup {
    title: string
    sections: Section[]
}

type Offered = {
    pages: ChatPages
    providers: boolean
    models: boolean
    bypass: boolean
    servers?: boolean
    search?: boolean
    spending?: boolean
}

/** The pages in groups; the per-chat ones exist only when the engine offers them. */
export function sectionGroups(offered: Offered): SectionGroup[] {
    const { pages, providers, models, bypass, servers, search, spending } = offered
    const only = (condition: unknown, name: Section): Section[] => (condition ? [name] : [])
    const groups: SectionGroup[] = [
        { title: 'App', sections: ['General', 'Chats', 'Shortcuts'] },
        {
            title: 'AI',
            sections: [
                ...only(providers, 'Providers'),
                ...only(models, 'Models'),
                ...only(spending, 'Spending'),
            ],
        },
        {
            title: 'Agent',
            sections: [
                ...only(pages.instructions, 'Instructions'),
                ...only(pages.memory, 'Memory'),
                ...only(pages.grants || bypass, 'Permissions'),
                ...only(servers || pages.mcp, 'MCP servers'),
                ...only(search, 'Web search'),
                ...only((pages.details?.hooks?.length ?? 0) > 0, 'Hooks'),
            ],
        },
        { title: 'About', sections: ['Engine', 'About'] },
    ]
    return groups.filter(g => g.sections.length > 0)
}

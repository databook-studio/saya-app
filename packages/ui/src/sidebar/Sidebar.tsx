import type { AboutHost } from '../settings/host-types'
import { Bell, Bookmark, Archive, Ellipsis, Pin, Search, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { KEYS } from '../frame'
import { Menu } from '../primitives'
import { MAX_QUERY } from '../state/chat-search'
import { filterSidebar, type SidebarModel } from '../state/sidebar-model'
import type { EngineFeatures, EngineState, SessionListState } from '../state/types'
import type { AboutMode } from './AboutDialog'
import { ProfileFooter, type SidebarBanner } from './ProfileFooter'
import { NewChatMenu } from './NewChatMenu'
import { OtherSaved } from './OtherSaved'
import { OlderButton } from './OlderButton'
import { useOlderChats, type OlderChats } from './useOlderChats'
import { SessionList } from './SessionList'
import { SnippetContext } from './Snippet'
import { keepOrder } from './keep-order'
import { useSavedSearch, type SavedChats } from './useSavedSearch'
import type { RowActions, WorktreeActions } from './types'
import { WorkspaceSection } from './WorkspaceSection'

type Props = {
    /** The sidebar toggle with back and forward, shown in the top row. */
    controls: ReactNode
    model: SidebarModel
    list: SessionListState
    activeId: string | undefined
    /** Recently used folders, newest first, offered by "New chat". */
    recent: readonly string[]
    features: EngineFeatures
    engine: EngineState
    disabled: boolean
    banner: SidebarBanner | undefined
    /** Counts up each time the search shortcut is used. */
    searchSignal: number
    /** Chats whose cached messages contain the query. Absent: only titles are searched. */
    searchText?: (query: string) => ReadonlySet<string>
    /** The engine's search over saved chats. Absent: only what the app holds is searched. */
    saved?: SavedChats | undefined
    /** Counts up each time the new-chat shortcut is used. */
    newChatSignal: number
    /** Starts an empty chat in a folder. */
    onNewIn: (cwd: string) => void
    actions: RowActions
    /** Present when a chat can be started without a folder. */
    onNoFolder?: (() => void) | undefined
    worktree?: WorktreeActions
    onRetry: () => void
    onAbout: (mode: AboutMode) => void
    /** Opens the Skills page. Absent: the engine does not list skills. */
    onSkills?: (() => void) | undefined
    /** The app's own facts, for its version at the foot. */
    about?: AboutHost | undefined
    /** Opens the Saved prompts page. Absent: the app keeps none. */
    onPrompts?: (() => void) | undefined
    /** Opens the Reminders page, with how many are waiting. Absent: the app keeps none. */
    reminders?: { count: number; onOpen: () => void } | undefined
    /** Opens the settings dialog. Absent: Settings is unavailable. */
    onSettings?: () => void
    /** Present when the host can choose a folder. */
    onOpenFolder: (() => void) | undefined
    shortcuts: { search: string; newChat: string }
    open: boolean
    /** Present when the engine sends its chats a page at a time. */
    older?: OlderChats | undefined
    /** The drag handle that resizes the sidebar. */
    resizer: ReactNode
}

/**
 * Left sidebar: the nav rows, the folders with their chats, and the engine row. It is a
 * navigation landmark named "Sessions".
 */
export function Sidebar(props: Props) {
    const { model, list, activeId, features, disabled, saved } = props
    const [showArchived, setShowArchived] = useState(false)
    const [query, setQuery] = useState('')
    const input = useRef<HTMLInputElement>(null)
    const { searchSignal, searchText } = props

    // The search shortcut focuses the always-visible box.
    useEffect(() => {
        if (searchSignal !== 0) input.current?.focus()
    }, [searchSignal])

    const hits = useMemo(() => searchText?.(query), [searchText, query])
    const found = useSavedSearch(query, saved)
    const [pointedAt, setPointedAt] = useState<SidebarModel>()
    const steady = keepOrder(model, pointedAt)
    const matching = filterSidebar(steady, query, new Set([...(hits ?? []), ...found.hits.keys()]))
    const older = useOlderChats(matching, list, query, props.older)
    const shown = older.model
    const archivedElsewhere = older.unread && props.older?.archivedElsewhere === true
    const toggleArchived = () => {
        if (!showArchived && older.unread) void props.older?.loadAll()
        setShowArchived(value => !value)
    }
    const listed = new Set(
        [...model.pinned, ...model.archived, ...model.groups.flatMap(g => g.sessions)].flatMap(
            row => [row.sessionId, ...(row.children ?? []).map(c => c.sessionId)]
        )
    )
    const others = [...found.hits.values()].filter(h => !listed.has(h.sessionId))
    // Opening a found chat goes to the words in it.
    const actions = {
        ...props.actions,
        onOpen: (id: string) => {
            const hit = found.hits.get(id)
            if (hit && saved) saved.open(hit, found.query)
            else props.actions.onOpen(id)
        },
    }
    const snippets = { query: found.query, of: (id: string) => found.hits.get(id)?.snippet }
    const empty = shown.groups.every(g => g.sessions.length === 0) && shown.pinned.length === 0
    const list_ = { activeId, disabled, canLoad: features.load, canClose: features.close, actions }
    return (
        <nav className="saya-sidebar" aria-label="Sessions" hidden={!props.open}>
            <div className="saya-bar" data-tauri-drag-region>
                {props.controls}
            </div>
            <div className="saya-search-box">
                <Search size={14} aria-hidden="true" />
                <input
                    ref={input}
                    type="search"
                    className="saya-search"
                    aria-label="Search chats"
                    placeholder={`Search chats (${props.shortcuts.search})`}
                    value={query}
                    maxLength={MAX_QUERY}
                    onChange={event => setQuery(event.target.value)}
                    onKeyDown={event => {
                        if (event.key === 'Escape') setQuery('')
                    }}
                />
            </div>
            <div
                className="saya-sidebar-scroll"
                onScroll={older.onScroll}
                onPointerEnter={() => setPointedAt(model)}
                onPointerLeave={() => setPointedAt(undefined)}
            >
                <NewChatMenu
                    recent={props.recent}
                    disabled={disabled}
                    onChooseFolder={props.onOpenFolder}
                    onNewIn={props.onNewIn}
                    onNoFolder={props.onNoFolder}
                    worktree={props.worktree}
                    openSignal={props.newChatSignal}
                    shortcut={props.shortcuts.newChat}
                />
                <button
                    type="button"
                    className="saya-nav-row"
                    disabled={!props.onSkills}
                    title={props.onSkills ? undefined : 'Skills are not available here yet.'}
                    onClick={props.onSkills}
                >
                    <Sparkles size={16} aria-hidden="true" />
                    Skills
                </button>
                {props.onPrompts && (
                    <button type="button" className="saya-nav-row" onClick={props.onPrompts}>
                        <Bookmark size={16} aria-hidden="true" />
                        Saved prompts
                    </button>
                )}
                {props.reminders && (
                    <button type="button" className="saya-nav-row" onClick={props.reminders.onOpen}>
                        <Bell size={16} aria-hidden="true" />
                        Reminders{' '}
                        {props.reminders.count > 0 && (
                            <span className="saya-nav-count">{props.reminders.count}</span>
                        )}
                    </button>
                )}
                <Menu
                    trigger={
                        <button type="button" className="saya-nav-row">
                            <Ellipsis size={16} aria-hidden="true" />
                            More
                        </button>
                    }
                    items={[
                        ...(props.onOpenFolder
                            ? [{ label: 'Open folder…', onSelect: props.onOpenFolder }]
                            : []),
                        ...(props.onSettings
                            ? [
                                  {
                                      label: 'Settings',
                                      shortcut: KEYS.settings,
                                      onSelect: props.onSettings,
                                  },
                              ]
                            : []),
                        { label: 'About Saya', onSelect: () => props.onAbout('about') },
                    ]}
                />
                {list.status === 'loading' && empty && (
                    <p className="saya-empty" role="status">
                        Loading chats
                    </p>
                )}
                {list.status === 'error' && (
                    <div className="saya-empty" role="alert">
                        <p>{`Could not load your chats. ${list.message}`}</p>
                        <button type="button" className="saya-btn" onClick={props.onRetry}>
                            Try again
                        </button>
                    </div>
                )}
                {query && empty && shown.archived.length === 0 && others.length === 0 && (
                    <p className="saya-empty">No chats match.</p>
                )}
                <SnippetContext.Provider value={snippets}>
                    {shown.pinned.length > 0 && (
                        <section className="saya-workspace" aria-label="Pinned">
                            <h2 className="saya-section-title">
                                <Pin size={12} aria-hidden="true" />
                                Pinned
                            </h2>
                            <SessionList rows={shown.pinned} showFolder {...list_} />
                        </section>
                    )}
                    {shown.groups.map(group => (
                        <WorkspaceSection
                            key={group.cwd}
                            group={group}
                            activeId={activeId}
                            disabled={disabled}
                            canLoad={features.load}
                            canClose={features.close}
                            forceOpen={query !== ''}
                            onNew={props.onNewIn}
                            worktree={props.worktree}
                            actions={actions}
                        />
                    ))}
                    <OlderButton more={older.more} reading={older.reading} onShow={older.show} />
                    {(shown.archived.length > 0 || archivedElsewhere) && (
                        <section className="saya-workspace" aria-label="Archived">
                            <button
                                type="button"
                                className="saya-nav-row"
                                aria-expanded={showArchived || query !== ''}
                                onClick={toggleArchived}
                            >
                                <Archive size={16} aria-hidden="true" />
                                {older.unread ? 'Archived' : `Archived (${shown.archived.length})`}
                            </button>
                            {(showArchived || query !== '') && (
                                <SessionList rows={shown.archived} showFolder {...list_} />
                            )}
                            {showArchived && query === '' && actions.onDeleteArchived && (
                                <button
                                    type="button"
                                    className="saya-nav-row saya-nav-danger"
                                    disabled={disabled}
                                    onClick={actions.onDeleteArchived}
                                >
                                    <Trash2 size={16} aria-hidden="true" />
                                    Delete all archived…
                                </button>
                            )}
                        </section>
                    )}
                </SnippetContext.Provider>
                <OtherSaved
                    hits={others}
                    query={found.query}
                    disabled={disabled}
                    onOpen={hit => saved?.open(hit, found.query)}
                />
                {found.truncated && (
                    <p className="saya-empty">Not every saved chat was searched.</p>
                )}
            </div>
            <ProfileFooter
                engine={props.engine}
                about={props.about}
                banner={props.banner}
                onAbout={props.onAbout}
                onSettings={props.onSettings}
            />
            {props.resizer}
        </nav>
    )
}

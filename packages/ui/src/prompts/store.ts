import { PersistedStore, type Persistence } from '../state/persisted'
import { cleanPrompts, MAX_PROMPTS, problemWith, tidy, type SavedPrompt } from './model'

export interface SavedPrompts {
    prompts: SavedPrompt[]
}

export interface PromptsState extends SavedPrompts {
    /** The file could not be read: nothing is changed or written, so it stays as it is. */
    broken?: true
}

const BROKEN = 'Your saved prompts could not be read. The file was left as it is.'

export class PromptStore extends PersistedStore<PromptsState> {
    private readonly failed: { load: boolean }

    constructor(host: Persistence<SavedPrompts> | undefined) {
        const failed = { load: false }
        super(
            { prompts: [] },
            host && {
                load: () =>
                    host.load().catch((error: unknown) => {
                        failed.load = true
                        throw error
                    }),
                save: ({ prompts }) => host.save({ prompts }),
            }
        )
        this.failed = failed
    }

    override async hydrate(): Promise<void> {
        await super.hydrate()
        if (this.failed.load) this.set({ prompts: [], broken: true })
    }

    /** Adds a prompt, or replaces the one with `id`. Returns why it was refused. */
    put(wish: { name: string; text: string }, id?: string): string | undefined {
        if (this.snapshot.broken) return BROKEN
        const { prompts } = this.snapshot
        const problem = problemWith(prompts, wish, id)
        if (problem) return problem
        const next = { name: wish.name.trim(), text: tidy(wish.text) }
        this.change({
            prompts: prompts.some(p => p.id === id)
                ? prompts.map(p => (p.id === id ? { id: p.id, ...next } : p))
                : [...prompts, { id: crypto.randomUUID(), ...next }],
        })
        return undefined
    }

    remove(id: string): void {
        if (this.snapshot.broken) return
        this.change({ prompts: this.snapshot.prompts.filter(p => p.id !== id) })
    }

    protected clean(raw: unknown): PromptsState {
        return { prompts: cleanPrompts(raw) }
    }

    protected combine(loaded: PromptsState, current: PromptsState): PromptsState {
        return { prompts: [...loaded.prompts, ...current.prompts].slice(0, MAX_PROMPTS) }
    }
}

import type { SetupModels } from '@saya/acp-client'
import { keyNameFor } from '../setup/key-name'
import { isChatFolder } from '../utils/format'
import { providerName } from '../utils/provider-name'
import {
    effortOption,
    modelOption,
    profileOption,
    providerOption,
    selectableModes,
    type SelectOption,
} from './modes'
import { StoreFolders } from './store-folders'
import type { SessionView } from './types'

/** What new chats start with, from the user's settings. Both are only ever engine-offered values. */
export interface NewChatDefaults {
    mode?: string
    model?: string
    effort?: string
}

/** A chat without a folder starts in Ask, or in the default that allows even less. */
const careful = (mode: string | undefined) =>
    mode === 'read-only' || mode === 'plan' ? mode : 'ask'

/** The per-chat mode, model and effort actions, and the defaults a new chat gets. */
export class StorePrefs extends StoreFolders {
    private defaults: NewChatDefaults = {}

    /** Replaces the defaults. A value the engine does not offer for a chat is skipped, never forced. */
    setNewChatDefaults(next: NewChatDefaults): void {
        this.defaults = next
    }

    /** A chat by id, or the one in view when no id is given. */
    protected target(sessionId?: string): SessionView | undefined {
        return sessionId === undefined ? this.active() : this.snapshot.sessions[sessionId]
    }

    /** Only a mode the engine reported; its dangerous mode only after the user opted in. */
    async setMode(modeId: string, sessionId?: string): Promise<void> {
        await this.applyMode(modeId, sessionId)
    }

    /** `setMode`, saying whether the engine now has the mode. */
    protected async applyMode(modeId: string, sessionId?: string): Promise<boolean> {
        const view = this.target(sessionId)
        if (!view || view.settingsPending) return false
        // A chat without a folder is never put in a mode that skips approvals.
        const bypass = this.snapshot.features.bypass === true && !isChatFolder(view.cwd)
        if (!selectableModes(view.modes, bypass).some(mode => mode.id === modeId)) return false
        const id = view.sessionId
        this.dispatch(id, { type: 'settings_pending', pending: true })
        let done = false
        try {
            await this.client.setMode(id, modeId)
            this.dispatch(id, {
                type: 'update',
                update: { sessionUpdate: 'current_mode_update', currentModeId: modeId },
            })
            done = true
        } catch (error) {
            this.fail(error)
        }
        this.dispatch(id, { type: 'settings_pending', pending: false })
        return done
    }

    /** Changes the model: a value the engine offered for the `model` option. */
    async setModel(value: string, sessionId?: string): Promise<void> {
        await this.setSelect(modelOption, value, sessionId)
    }

    /** Switches the chat to another usable provider; the engine answers with that provider's models. */
    async setProvider(value: string, sessionId?: string): Promise<void> {
        await this.setSelect(providerOption, value, sessionId)
    }

    /**
     * Another provider's model: the provider first, then the model from the list the engine sent
     * back. A refused switch stops there; a model that list lacks keeps the provider's own and says so.
     */
    async setProviderModel(provider: string, model: string, sessionId?: string): Promise<void> {
        await this.setProvider(provider, sessionId)
        const view = this.target(sessionId)
        const now = view && providerOption(view.configOptions)
        if (!view || now?.currentValue !== provider) return
        const offered = modelOption(view.configOptions)?.options.some(o => o.value === model)
        if (offered) await this.setModel(model, sessionId)
        else
            this.patch({
                notice: `${model} is not in the list for ${providerName(now.options.find(o => o.value === provider)?.name ?? provider)}.`,
            })
    }

    /**
     * A provider's models with what is known about each, for the picker. Absent when the engine
     * has no such request or cannot list. The key is named, never carried.
     */
    async modelFacts(provider?: string): Promise<SetupModels | undefined> {
        const setup = this.client.saya.setup
        if (setup.version < 2) return undefined
        try {
            const id = provider ?? (await setup.status()).provider
            if (!id) return undefined
            const keyName = keyNameFor(id)
            return await setup.models({ provider: id, ...(keyName ? { keyName } : {}) })
        } catch {
            return undefined
        }
    }

    /** Serves this chat from a configured profile (the engine's per-chat override of the active phase). */
    async setProfile(value: string, sessionId?: string): Promise<void> {
        await this.setSelect(profileOption, value, sessionId)
    }

    /** Changes the reasoning effort: a value the engine offered for the `effort` option. */
    async setEffort(value: string, sessionId?: string): Promise<void> {
        await this.setSelect(effortOption, value, sessionId)
    }

    private async setSelect(
        find: (options: SessionView['configOptions']) => SelectOption | undefined,
        value: string,
        sessionId?: string
    ): Promise<void> {
        await this.applySelect(find, value, sessionId)
    }

    /** `setSelect`, saying whether the engine now has the value. */
    protected async applySelect(
        find: (options: SessionView['configOptions']) => SelectOption | undefined,
        value: string,
        sessionId?: string
    ): Promise<boolean> {
        const view = this.target(sessionId)
        const option = view && find(view.configOptions)
        if (!view || !option || view.settingsPending) return false
        if (!option.options.some(choice => choice.value === value)) return false
        const id = view.sessionId
        this.dispatch(id, { type: 'settings_pending', pending: true })
        let done = false
        try {
            const configOptions = await this.client.setConfigOption(id, option.id, value)
            this.dispatch(id, {
                type: 'update',
                update: { sessionUpdate: 'config_option_update', configOptions },
            })
            done = true
        } catch (error) {
            this.fail(error)
        }
        this.dispatch(id, { type: 'settings_pending', pending: false })
        return done
    }

    /** Right after a chat is created: the user's default mode and model, where they differ. */
    protected async applyDefaults(sessionId: string): Promise<void> {
        const { model, effort } = this.defaults
        const view = this.snapshot.sessions[sessionId]
        const mode = isChatFolder(view?.cwd ?? '')
            ? careful(this.defaults.mode)
            : this.defaults.mode
        const modes = view?.modes
        if (mode && modes?.currentModeId !== mode) await this.setMode(mode, sessionId)
        const option = modelOption(this.snapshot.sessions[sessionId]?.configOptions ?? [])
        if (model && option && option.currentValue !== model) await this.setModel(model, sessionId)
        // After the model: the effort option exists only for some models.
        const level = effortOption(this.snapshot.sessions[sessionId]?.configOptions ?? [])
        if (effort && level && level.currentValue !== effort)
            await this.setEffort(effort, sessionId)
    }
}

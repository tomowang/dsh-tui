/**
 * Data shapes for the `/model` provider-profile overlay: the read model that
 * joins `ctx.llm`'s provider directory with `ctx.settings`' stored sections,
 * the raw shape stored at each provider's settings path, and the mutable
 * draft one add/edit form works with before a save round-trips it back.
 * @module @tomowang/dsh-tui/tui/modelProfile/types
 */

/** One model entry within a provider's catalog. */
export interface ModelEntry {
  readonly id: string
  readonly name?: string
  readonly contextWindow?: number
  readonly maxTokens?: number
}

/** One model an endpoint reported during discovery, not yet added to a draft. */
export interface DiscoveredModel {
  readonly id: string
  readonly name?: string
  readonly contextWindow?: number
  readonly maxTokens?: number
}

/** Raw shape stored at a provider's settings path (subset of `PiAiProviderProfile`). */
export interface StoredProviderProfile {
  readonly displayName?: string
  readonly api?: string
  readonly baseURL?: string
  readonly apiKeyEnv?: string
  readonly models?: readonly ModelEntry[]
}

/** One provider route as shown in the overlay's list view. */
export interface ProviderRow {
  readonly route: string
  readonly displayName: string
  readonly settingsNs: string
  readonly settingsPath: readonly string[]
  /** Whether the user's settings document has an override for this route. */
  readonly configured: boolean
  /** Whether the route is currently registered/live in `ctx.llm`. */
  readonly live: boolean
  readonly api: string | undefined
  readonly baseURL: string | undefined
  readonly apiKeyRef: string
  readonly apiKeyConfigured: boolean
  readonly models: readonly ModelEntry[]
  /** Settings revision this row was read at; replayed as `expectedRevision` on write. */
  readonly revision: number | undefined
}

/** Editable draft for the add/edit form; never carries the raw API key once saved. */
export interface ProviderDraft {
  readonly route: string
  readonly isNew: boolean
  readonly settingsNs: string
  readonly settingsPath: readonly string[]
  readonly displayName: string
  readonly api: string
  readonly baseURL: string
  readonly apiKeyRef: string
  readonly apiKeyConfigured: boolean
  /** Local-only plaintext key entered in this session; empty means "keep current" unless `clearApiKey` is set. */
  readonly apiKeyDraft: string
  /** When `true` (and `apiKeyDraft` is empty), delete the stored credential on save. */
  readonly clearApiKey?: boolean
  readonly models: readonly ModelEntry[]
  readonly revision: number | undefined
}

/** One selectable reasoning effort reported by an adapter for a model. */
export interface ReasoningEffortOption {
  readonly id: string
  readonly name: string
  readonly description?: string
}

/** Clamps a model-picker cursor index into `[0, catalogLength - 1]` (0 for an empty catalog). */
export function clampModelIndex(index: number, catalogLength: number): number {
  return Math.max(0, Math.min(catalogLength - 1, index))
}

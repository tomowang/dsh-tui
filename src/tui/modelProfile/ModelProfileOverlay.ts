/**
 * `/model` overlay: provider list, add/edit form, and the form's nested
 * model-catalog editor, as one component. The three used to be three
 * separate Ink components (`ProviderList`/`ProviderForm`/`ModelListEditor`)
 * switched by conditional mounting, with the form's local field state reset
 * via a React `key={formKey}` remount trick. pi-tui has no nested-focus
 * delegation (only one `Component` is ever focused at a time) and no
 * remount-to-reset-state idiom, so this is one class instead: `showModels`
 * picks which of the three views is active, and `syncFormState` reinitializes
 * the form's local fields from the store's draft whenever `formKey` changes
 * — the direct equivalent of the old remount, just explicit.
 * @module @tomowang/dsh-tui/tui/modelProfile/ModelProfileOverlay
 */

import type { Component, TUI } from '@earendil-works/pi-tui'
import { Key, matchesKey, truncateToWidth } from '@earendil-works/pi-tui'
import type { TuiActions } from '../actions.js'
import type { EffortPickerState, ModelPickerState, ModelProfileOverlayState, TuiStore } from '../store.js'
import { emptyMiniTextField, miniTextFieldInput, renderMiniTextField, type MiniTextFieldState } from '../miniTextField.js'
import { clampModelIndex, type ModelEntry, type ProviderDraft } from './types.js'
import { theme, fg } from '../theme.js'

const bold = (s: string): string => `\x1b[1m${s}\x1b[0m`
const secondary = fg(theme.secondary)
const muted = fg(theme.muted)
const errorColor = fg(theme.error)
const invert = (s: string): string => `\x1b[7m${s}\x1b[0m`

type TextField = 'route' | 'displayName' | 'api' | 'baseURL' | 'apiKey'

const DEFAULT_TERMINAL_ROWS = 24

function scrollWindow(total: number, selected: number, currentOffset: number, maxRows: number): { start: number; end: number } {
  if (total <= maxRows) return { start: 0, end: total }
  let start = Math.max(0, Math.min(currentOffset, total - maxRows))
  if (selected < start) start = selected
  else if (selected >= start + maxRows) start = selected - maxRows + 1
  return { start, end: start + maxRows }
}

export class ModelProfileOverlay implements Component {
  // --- list view: selection lives in the store; only the delete-confirm arm is local ---
  private confirmDelete: number | undefined
  private listScrollOffset = 0
  private pickerScrollOffset = 0
  private effortScrollOffset = 0
  private modelEditorScrollOffset = 0

  // --- form view: local until Save, reset whenever `formKey` changes ---
  private formKeySeen = -1
  private route: MiniTextFieldState = emptyMiniTextField()
  private displayName: MiniTextFieldState = emptyMiniTextField()
  private api: MiniTextFieldState = emptyMiniTextField()
  private baseURL: MiniTextFieldState = emptyMiniTextField()
  private apiKeyDraft: MiniTextFieldState = emptyMiniTextField()
  private clearApiKey = false
  private models: ModelEntry[] = []
  private showModels = false
  private focused = 0

  // --- nested model-list editor, valid while `showModels` ---
  private modelDraftId: MiniTextFieldState = emptyMiniTextField()
  private modelSelected = 0
  private modelInputFocused = false

  constructor(
    private readonly store: TuiStore,
    private readonly actions: TuiActions,
    private readonly tui?: TUI,
  ) {}

  invalidate(): void {}

  private viewportRows(chrome: number): number {
    const available = Math.max(6, (this.tui?.terminal.rows ?? DEFAULT_TERMINAL_ROWS) - 1)
    return Math.max(1, available - chrome)
  }

  private textFields(draft: ProviderDraft): TextField[] {
    return draft.isNew ? ['route', 'displayName', 'api', 'baseURL', 'apiKey'] : ['displayName', 'api', 'baseURL', 'apiKey']
  }

  /** Reinitialize form-local state from the store's draft when `formKey` changes — the equivalent of the old `key={formKey}` remount. */
  private syncFormState(mp: ModelProfileOverlayState): ProviderDraft | undefined {
    if (mp.view !== 'form' || mp.draft === undefined) return undefined
    const draft = mp.draft
    if (mp.formKey !== this.formKeySeen) {
      this.formKeySeen = mp.formKey
      this.route = emptyMiniTextField(draft.route)
      this.displayName = emptyMiniTextField(draft.displayName)
      this.api = emptyMiniTextField(draft.api)
      this.baseURL = emptyMiniTextField(draft.baseURL)
      this.apiKeyDraft = emptyMiniTextField('')
      this.clearApiKey = false
      this.models = [...draft.models]
      this.showModels = false
      this.focused = 0
      this.modelDraftId = emptyMiniTextField()
      this.modelSelected = 0
      this.modelInputFocused = false
    }
    return draft
  }

  private buildDraft(draft: ProviderDraft): ProviderDraft {
    return {
      ...draft,
      route: draft.isNew ? this.route.value.trim() : draft.route,
      displayName: this.displayName.value,
      api: this.api.value,
      baseURL: this.baseURL.value,
      apiKeyDraft: this.apiKeyDraft.value,
      ...(this.clearApiKey && this.apiKeyDraft.value === '' ? { clearApiKey: true } : {}),
      models: this.models,
    }
  }

  render(width: number): string[] {
    const overlay = this.store.getSnapshot().overlay
    if (overlay.kind !== 'modelProfile') return []
    const mp = overlay.modelProfile
    if (mp.view === 'effort' && mp.effortPicker !== undefined) return this.renderEffortPicker(mp.effortPicker, mp, width)
    if (mp.view === 'picker' && mp.picker !== undefined) return this.renderPicker(mp.picker, mp, width)
    const draft = this.syncFormState(mp)
    if (draft !== undefined) return this.showModels ? this.renderModelListEditor(mp, width) : this.renderForm(draft, mp, width)
    return this.renderList(mp, width)
  }

  private renderList(mp: ModelProfileOverlayState, width: number): string[] {
    const { providers, selected, busy, error } = mp
    const maxRows = this.viewportRows(2 + (error === undefined ? 0 : 1))
    const total = providers?.length ?? 0
    const { start, end } = scrollWindow(total, selected, this.listScrollOffset, maxRows)
    this.listScrollOffset = start
    const rangeHint = total > maxRows ? ` (${start + 1}-${end} of ${total})` : ''
    const lines: string[] = [truncateToWidth(bold(secondary(`Model providers${rangeHint}`)), width)]
    if (error !== undefined) lines.push(truncateToWidth(errorColor(error), width))
    if (busy && providers === undefined) lines.push(muted('Loading…'))
    if (providers !== undefined) {
      for (let index = start; index < end; index++) {
        const row = providers[index]
        const marker = row.configured ? '● ' : '○ '
        const effortSuffix = mp.activeModel?.reasoningEffort === undefined ? '' : ` · ${mp.activeModel.reasoningEffort}`
        const active = mp.activeModel?.provider === row.route ? ` (active: ${mp.activeModel.model}${effortSuffix})` : ''
        const noKey = row.apiKeyConfigured ? '' : ' [no api key]'
        const notRegistered = row.live ? '' : ' [not registered]'
        const confirm = this.confirmDelete === index ? ' — press d again to delete' : ''
        const text = truncateToWidth(`${index === selected ? '› ' : '  '}${marker}${row.displayName}${active}${noKey}${notRegistered}${confirm}`, width)
        lines.push(index === selected ? invert(text) : text)
      }
    }
    if (providers?.length === 0) lines.push(muted('No providers configured yet — press a to add one.'))
    lines.push(truncateToWidth(muted('↑↓ select · s set active model · enter edit · a add · d delete · esc close'), width))
    return lines
  }

  private handleListInput(data: string, mp: ModelProfileOverlayState): void {
    const { providers, selected } = mp
    if (matchesKey(data, Key.escape)) {
      this.actions.closeModelProfile()
      return
    }
    if (providers === undefined || providers.length === 0) {
      if (data === 'a') this.actions.createProvider()
      return
    }
    if (matchesKey(data, Key.up)) {
      this.confirmDelete = undefined
      this.actions.selectProvider(Math.max(0, selected - 1))
      return
    }
    if (matchesKey(data, Key.down)) {
      this.confirmDelete = undefined
      this.actions.selectProvider(Math.min(providers.length - 1, selected + 1))
      return
    }
    if (matchesKey(data, Key.pageUp)) {
      this.confirmDelete = undefined
      this.actions.selectProvider(Math.max(0, selected - this.viewportRows(2 + (mp.error === undefined ? 0 : 1))))
      return
    }
    if (matchesKey(data, Key.pageDown)) {
      this.confirmDelete = undefined
      this.actions.selectProvider(Math.min(providers.length - 1, selected + this.viewportRows(2 + (mp.error === undefined ? 0 : 1))))
      return
    }
    if (matchesKey(data, Key.enter)) {
      this.actions.editProvider(providers[selected].route)
      return
    }
    if (data === 'a') {
      this.actions.createProvider()
      return
    }
    if (data === 's') {
      this.actions.openModelPicker(providers[selected].route)
      return
    }
    if (data === 'd') {
      if (this.confirmDelete === selected) {
        this.confirmDelete = undefined
        this.actions.deleteProvider(providers[selected])
      } else {
        this.confirmDelete = selected
      }
      return
    }
    this.confirmDelete = undefined
  }

  /**
   * The `s` pane: one provider's model catalog, with the persisted default
   * marked, so choosing among several models isn't limited to `models[0]`.
   */
  private renderPicker(picker: ModelPickerState, mp: ModelProfileOverlayState, width: number): string[] {
    const row = mp.providers?.find(candidate => candidate.route === picker.route)
    const models = row?.models ?? []
    const selected = Math.min(picker.selected, Math.max(0, models.length - 1))
    const maxRows = this.viewportRows(2 + (mp.error === undefined ? 0 : 1))
    const { start, end } = scrollWindow(models.length, selected, this.pickerScrollOffset, maxRows)
    this.pickerScrollOffset = start
    const rangeHint = models.length > maxRows ? ` (${start + 1}-${end} of ${models.length})` : ''
    const lines: string[] = [truncateToWidth(bold(secondary(`Model for ${row?.displayName ?? picker.route}${rangeHint}`)), width)]
    if (mp.error !== undefined) lines.push(truncateToWidth(errorColor(mp.error), width))
    for (let index = start; index < end; index++) {
      const model = models[index]
      const isActive = mp.activeModel?.provider === picker.route && mp.activeModel.model === model.id
      const marker = isActive ? '● ' : '○ '
      const name = model.name === undefined || model.name === model.id ? '' : ` — ${model.name}`
      const activeTag = !isActive
        ? ''
        : mp.activeModel?.reasoningEffort === undefined
          ? ' (active)'
          : ` (active · ${mp.activeModel.reasoningEffort})`
      const text = truncateToWidth(`${index === selected ? '› ' : '  '}${marker}${model.id}${name}${activeTag}`, width)
      lines.push(index === selected ? invert(text) : text)
    }
    if (models.length === 0) lines.push(muted('No models in this provider’s catalog.'))
    lines.push(truncateToWidth(muted('↑↓/PgUp/PgDn select · enter set active model · esc back'), width))
    return lines
  }

  private handlePickerInput(data: string, picker: ModelPickerState, mp: ModelProfileOverlayState): void {
    if (matchesKey(data, Key.escape)) {
      this.actions.closeModelPicker()
      return
    }
    const row = mp.providers?.find(candidate => candidate.route === picker.route)
    if (row === undefined || row.models.length === 0) return
    const page = this.viewportRows(2 + (mp.error === undefined ? 0 : 1))
    if (matchesKey(data, Key.up)) {
      this.actions.selectModel(picker.selected - 1)
      return
    }
    if (matchesKey(data, Key.down)) {
      this.actions.selectModel(picker.selected + 1)
      return
    }
    if (matchesKey(data, Key.pageUp)) {
      this.actions.selectModel(picker.selected - page)
      return
    }
    if (matchesKey(data, Key.pageDown)) {
      this.actions.selectModel(picker.selected + page)
      return
    }
    if (matchesKey(data, Key.home)) {
      this.actions.selectModel(0)
      return
    }
    if (matchesKey(data, Key.end)) {
      this.actions.selectModel(row.models.length - 1)
      return
    }
    if (matchesKey(data, Key.enter)) {
      const model = row.models[clampModelIndex(picker.selected, row.models.length)]
      if (model !== undefined) this.actions.setActiveModel(picker.route, model.id)
    }
  }

  /** Reasoning-effort pane shown after picking a model that advertises selectable efforts. */
  private renderEffortPicker(ep: EffortPickerState, mp: ModelProfileOverlayState, width: number): string[] {
    const rowCount = ep.efforts.length + 1
    const selected = Math.min(ep.selected, rowCount - 1)
    const isSameModel = mp.activeModel?.provider === ep.route && mp.activeModel.model === ep.model
    const maxRows = this.viewportRows(2 + (mp.error === undefined ? 0 : 1))
    const { start, end } = scrollWindow(rowCount, selected, this.effortScrollOffset, maxRows)
    this.effortScrollOffset = start
    const rangeHint = rowCount > maxRows ? ` (${start + 1}-${end} of ${rowCount})` : ''
    const lines: string[] = [truncateToWidth(bold(secondary(`Reasoning effort for ${ep.route}/${ep.model}${rangeHint}`)), width)]
    if (mp.error !== undefined) lines.push(truncateToWidth(errorColor(mp.error), width))

    const defaultActive = isSameModel && mp.activeModel?.reasoningEffort === undefined
    const defaultHint = ep.defaultEffort === undefined ? '' : ` (${ep.defaultEffort})`
    const rows: string[] = [
      truncateToWidth(`${selected === 0 ? '› ' : '  '}${defaultActive ? '● ' : '○ '}Default${defaultHint}${defaultActive ? ' (active)' : ''}`, width),
      ...ep.efforts.map((effort, index) => {
        const rowIndex = index + 1
        const isActive = isSameModel && mp.activeModel?.reasoningEffort === effort.id
        const desc = effort.description === undefined ? '' : ` — ${effort.description}`
        return truncateToWidth(`${rowIndex === selected ? '› ' : '  '}${isActive ? '● ' : '○ '}${effort.name}${desc}${isActive ? ' (active)' : ''}`, width)
      }),
    ]
    for (let index = start; index < end; index++) {
      lines.push(index === selected ? invert(rows[index]) : rows[index])
    }
    lines.push(truncateToWidth(muted('↑↓ select · enter apply · esc back'), width))
    return lines
  }

  private handleEffortInput(data: string, ep: EffortPickerState): void {
    if (matchesKey(data, Key.escape)) {
      this.actions.closeEffortPicker()
      return
    }
    if (matchesKey(data, Key.up)) {
      this.actions.selectEffort(ep.selected - 1)
      return
    }
    if (matchesKey(data, Key.down)) {
      this.actions.selectEffort(ep.selected + 1)
      return
    }
    if (matchesKey(data, Key.enter)) {
      const rowCount = ep.efforts.length + 1
      const index = clampModelIndex(ep.selected, rowCount)
      const effort = index === 0 ? undefined : ep.efforts[index - 1]?.id
      this.actions.applyModelSelection(ep.route, ep.model, effort)
    }
  }

  private renderForm(draft: ProviderDraft, mp: ModelProfileOverlayState, width: number): string[] {
    const textFields = this.textFields(draft)
    const modelsRow = textFields.length
    const saveRow = textFields.length + 1
    const fieldState: Record<TextField, MiniTextFieldState> = {
      route: this.route,
      displayName: this.displayName,
      api: this.api,
      baseURL: this.baseURL,
      apiKey: this.apiKeyDraft,
    }
    const labels: Record<TextField, string> = {
      route: 'Route',
      displayName: 'Name',
      api: 'Protocol',
      baseURL: 'Base URL',
      apiKey: this.clearApiKey
        ? 'API key (will clear on save — ctrl+x to keep)'
        : draft.apiKeyConfigured
          ? 'API key (set — leave blank to keep, ctrl+x to clear)'
          : 'API key',
    }
    const lines: string[] = [truncateToWidth(bold(secondary(draft.isNew ? 'Add provider' : `Edit ${draft.displayName || draft.route}`)), width)]
    if (mp.error !== undefined) lines.push(truncateToWidth(errorColor(mp.error), width))
    textFields.forEach((field, index) => {
      const isFocused = this.focused === index
      const mask = field === 'apiKey' ? '*' : undefined
      const prefix = `${isFocused ? '› ' : '  '}${labels[field]}: `
      lines.push(truncateToWidth(`${prefix}${renderMiniTextField(fieldState[field], isFocused, mask)}`, width))
    })
    const modelsText = truncateToWidth(`${this.focused === modelsRow ? '› ' : '  '}Models (${this.models.length}) — enter to edit`, width)
    lines.push(this.focused === modelsRow ? invert(modelsText) : modelsText)
    const saveText = truncateToWidth(`${this.focused === saveRow ? '› ' : '  '}${mp.busy ? 'Saving…' : 'Save'}`, width)
    lines.push(this.focused === saveRow ? invert(saveText) : saveText)
    lines.push(truncateToWidth(muted('tab/shift+tab move · enter confirm field / activate row · esc cancel'), width))
    return lines
  }

  private handleFormInput(data: string, draft: ProviderDraft): void {
    const textFields = this.textFields(draft)
    const modelsRow = textFields.length
    const saveRow = textFields.length + 1
    const rowCount = textFields.length + 2
    if (matchesKey(data, Key.escape)) {
      this.actions.backToProviderList()
      return
    }
    if (matchesKey(data, 'shift+tab')) {
      this.focused = (this.focused - 1 + rowCount) % rowCount
      return
    }
    if (matchesKey(data, Key.tab)) {
      this.focused = (this.focused + 1) % rowCount
      return
    }
    if (matchesKey(data, Key.enter) && this.focused === modelsRow) {
      // A stale error from the form (or a previous discovery) belongs to the
      // pane that raised it, so clear it on every pane switch — the editor and
      // the form each render whatever `error` currently holds.
      this.actions.clearModelProfileError()
      this.showModels = true
      return
    }
    if (matchesKey(data, Key.enter) && this.focused === saveRow) {
      this.actions.saveProvider(this.buildDraft(draft))
      return
    }
    if (matchesKey(data, Key.enter) && this.focused < textFields.length) {
      this.focused = (this.focused + 1) % rowCount
      return
    }
    if (this.focused < textFields.length) {
      const field = textFields[this.focused]
      if (field === 'apiKey' && draft.apiKeyConfigured && matchesKey(data, Key.ctrl('x'))) {
        this.clearApiKey = !this.clearApiKey
        if (this.clearApiKey) this.apiKeyDraft = emptyMiniTextField('')
        return
      }
      const fieldState: Record<TextField, MiniTextFieldState> = {
        route: this.route,
        displayName: this.displayName,
        api: this.api,
        baseURL: this.baseURL,
        apiKey: this.apiKeyDraft,
      }
      const next = miniTextFieldInput(fieldState[field], data)
      if (next === undefined) return
      if (field === 'route') this.route = next
      else if (field === 'displayName') this.displayName = next
      else if (field === 'api') this.api = next
      else if (field === 'baseURL') this.baseURL = next
      else {
        this.apiKeyDraft = next
        if (next.value !== '') this.clearApiKey = false
      }
    }
  }

  private renderModelListEditor(mp: ModelProfileOverlayState, width: number): string[] {
    const hasDiscovered = mp.discovered !== undefined
    const fixedChrome = 3 + (mp.error === undefined ? 0 : 1) + (mp.busy ? 1 : 0) + (hasDiscovered ? 1 : 0)
    const bodyBudget = this.viewportRows(fixedChrome)
    const discoveredBudget = hasDiscovered && mp.discovered.length > 0
      ? Math.min(mp.discovered.length, Math.max(2, Math.floor(bodyBudget / 2)))
      : 0
    const modelsBudget = Math.max(1, bodyBudget - discoveredBudget)
    const { start, end } = scrollWindow(this.models.length, this.modelSelected, this.modelEditorScrollOffset, modelsBudget)
    this.modelEditorScrollOffset = start
    const rangeHint = this.models.length > modelsBudget ? ` (${start + 1}-${end} of ${this.models.length})` : ''

    const lines: string[] = [truncateToWidth(bold(secondary(`Models${rangeHint}`)), width)]
    if (mp.error !== undefined) lines.push(truncateToWidth(errorColor(mp.error), width))
    for (let index = start; index < end; index++) {
      const model = this.models[index]
      const isSelected = !this.modelInputFocused && index === this.modelSelected
      const text = truncateToWidth(`${isSelected ? '› ' : '  '}${model.id}${model.name === undefined ? '' : ` — ${model.name}`}`, width)
      lines.push(isSelected ? invert(text) : text)
    }
    if (this.models.length === 0) lines.push(muted('No models yet.'))
    lines.push(truncateToWidth(`${this.modelInputFocused ? '› ' : '  '}Add id: ${renderMiniTextField(this.modelDraftId, this.modelInputFocused)}`, width))
    if (mp.busy) lines.push(muted('Discovering…'))
    if (mp.discovered !== undefined) {
      if (mp.discovered.length === 0) {
        lines.push(muted('No models discovered.'))
      } else {
        lines.push(truncateToWidth(muted('Discovered — tab to the id field and type one to adopt it:'), width))
        const maxShown = mp.discovered.length > discoveredBudget ? Math.max(1, discoveredBudget - 1) : mp.discovered.length
        for (const model of mp.discovered.slice(0, maxShown)) {
          lines.push(truncateToWidth(muted(`  ${model.id}${model.name === undefined ? '' : ` — ${model.name}`}`), width))
        }
        const omitted = mp.discovered.length - maxShown
        if (omitted > 0) lines.push(muted(`  … +${omitted} more discovered`))
      }
    }
    lines.push(truncateToWidth(muted('tab toggle list/input · ↑↓ select · K/J reorder · x remove · g discover · esc back'), width))
    return lines
  }

  private addModel(id: string): void {
    const trimmed = id.trim()
    if (trimmed === '' || this.models.some(model => model.id === trimmed)) return
    const overlay = this.store.getSnapshot().overlay
    const discovered = overlay.kind === 'modelProfile' ? overlay.modelProfile.discovered : undefined
    const found = discovered?.find(model => model.id === trimmed)
    this.models = [...this.models, found === undefined ? { id: trimmed } : { ...found }]
    this.modelDraftId = emptyMiniTextField()
  }

  private handleModelListEditorInput(data: string, draft: ProviderDraft): void {
    if (matchesKey(data, Key.escape)) {
      // Drop any discovery error before returning to the form, so it can't
      // surface at the top of a pane it didn't come from.
      this.actions.clearModelProfileError()
      this.showModels = false
      return
    }
    if (matchesKey(data, Key.tab)) {
      this.modelInputFocused = !this.modelInputFocused
      return
    }
    if (this.modelInputFocused) {
      if (matchesKey(data, Key.enter)) {
        this.addModel(this.modelDraftId.value)
        return
      }
      const next = miniTextFieldInput(this.modelDraftId, data)
      if (next !== undefined) this.modelDraftId = next
      return
    }
    if (data === 'g') {
      this.actions.discoverModelsForDraft(this.buildDraft(draft))
      return
    }
    if (this.models.length === 0) return
    if ((data === 'K' || matchesKey(data, Key.shift('up'))) && this.modelSelected > 0) {
      const next = [...this.models]
      const prev = next[this.modelSelected - 1]
      next[this.modelSelected - 1] = next[this.modelSelected]
      next[this.modelSelected] = prev
      this.models = next
      this.modelSelected -= 1
      return
    }
    if ((data === 'J' || matchesKey(data, Key.shift('down'))) && this.modelSelected < this.models.length - 1) {
      const next = [...this.models]
      const after = next[this.modelSelected + 1]
      next[this.modelSelected + 1] = next[this.modelSelected]
      next[this.modelSelected] = after
      this.models = next
      this.modelSelected += 1
      return
    }
    if (matchesKey(data, Key.up)) {
      this.modelSelected = clampModelIndex(this.modelSelected - 1, this.models.length)
      return
    }
    if (matchesKey(data, Key.down)) {
      this.modelSelected = clampModelIndex(this.modelSelected + 1, this.models.length)
      return
    }
    if (data === 'x') {
      this.models = this.models.filter((_, index) => index !== this.modelSelected)
      this.modelSelected = clampModelIndex(this.modelSelected, this.models.length)
    }
  }

  handleInput(data: string): void {
    const overlay = this.store.getSnapshot().overlay
    if (overlay.kind !== 'modelProfile') return
    const mp = overlay.modelProfile
    if (mp.view === 'effort' && mp.effortPicker !== undefined) {
      this.handleEffortInput(data, mp.effortPicker)
      return
    }
    if (mp.view === 'picker' && mp.picker !== undefined) {
      this.handlePickerInput(data, mp.picker, mp)
      return
    }
    const draft = this.syncFormState(mp)
    if (draft !== undefined) {
      if (this.showModels) this.handleModelListEditorInput(data, draft)
      else this.handleFormInput(data, draft)
      return
    }
    this.handleListInput(data, mp)
  }
}

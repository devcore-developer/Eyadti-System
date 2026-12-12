// src/lib/permissions/receptionist-state.ts
//
// Task 3 Part 3 — pure state logic for the Receptionist permissions editor.
// Client-safe and unit-tested: the UI component renders from this reducer, and
// the server action consumes the same shape { mode, grantedKeys }.
//
// Invariants (spec §15/§16):
//   - a module-level "access" toggle drives its actions: disabling the module
//     clears/ignores its action selections (no CREATE while parent is disabled)
//   - presets (Basic / Full / Legacy-default) are only shortcuts; every
//     permission stays individually editable afterwards
//   - module availability is bounded by the CLINIC's enabled features
//     (spec §12/§23): a module whose clinic feature is off cannot be granted

import {
  RECEPTIONIST_PERMISSION_MODULES,
  RECEPTIONIST_LEGACY_PERMISSION_KEYS,
  RECEPTIONIST_BASIC_PRESET_KEYS,
} from "@/lib/permissions/receptionist-catalog"

export type EditorMode = "LEGACY" | "CUSTOM"

export interface PermissionEditorState {
  mode: EditorMode
  /** module keys collapsed in the UI (pure UI concern, kept in one place) */
  expandedModules: string[]
  /** granted action permission keys (only meaningful in CUSTOM mode) */
  granted: Set<string>
}

export function createInitialEditorState(
  mode: EditorMode,
  initialGrantedKeys: string[]
): PermissionEditorState {
  return {
    mode,
    expandedModules: [],
    granted: new Set(mode === "CUSTOM" ? initialGrantedKeys : []),
  }
}

/** Modules whose clinic feature is enabled (or that have no feature gate). */
export function availableModuleKeys(clinicFeatures: Record<string, boolean>): string[] {
  return RECEPTIONIST_PERMISSION_MODULES
    .filter(m => !m.featureKey || clinicFeatures[m.featureKey] === true)
    .map(m => m.key)
}

/** Action keys that belong to available modules only — the grantable universe. */
export function grantableActionKeys(clinicFeatures: Record<string, boolean>): Set<string> {
  const available = new Set(availableModuleKeys(clinicFeatures))
  const keys = new Set<string>()
  for (const m of RECEPTIONIST_PERMISSION_MODULES) {
    if (!available.has(m.key)) continue
    for (const a of m.actions) keys.add(a.key)
  }
  return keys
}

export function toggleModule(state: PermissionEditorState, moduleKey: string): PermissionEditorState {
  const expanded = state.expandedModules.includes(moduleKey)
    ? state.expandedModules.filter(k => k !== moduleKey)
    : [...state.expandedModules, moduleKey]
  return { ...state, expandedModules: expanded }
}

function moduleActionKeys(moduleKey: string): string[] {
  return RECEPTIONIST_PERMISSION_MODULES.find(m => m.key === moduleKey)?.actions.map(a => a.key) ?? []
}

/** Enable a module: grants ALL its action keys (admin deselects what's not wanted). */
export function enableModule(state: PermissionEditorState, moduleKey: string): PermissionEditorState {
  if (state.mode !== "CUSTOM") return state
  const next = new Set(state.granted)
  for (const k of moduleActionKeys(moduleKey)) next.add(k)
  return { ...state, granted: next }
}

/** Disable a module: revoke ALL its action keys (invalid combinations impossible). */
export function disableModule(state: PermissionEditorState, moduleKey: string): PermissionEditorState {
  if (state.mode !== "CUSTOM") return state
  const next = new Set(state.granted)
  for (const k of moduleActionKeys(moduleKey)) next.delete(k)
  return { ...state, granted: next }
}

export function isModuleEnabled(state: PermissionEditorState, moduleKey: string): boolean {
  return moduleActionKeys(moduleKey).some(k => state.granted.has(k))
}

export function toggleAction(state: PermissionEditorState, actionKey: string): PermissionEditorState {
  if (state.mode !== "CUSTOM") return state
  const next = new Set(state.granted)
  if (next.has(actionKey)) next.delete(actionKey)
  else next.add(actionKey)
  return { ...state, granted: next }
}

/** "Select all available actions within a module" (spec §15). */
export function selectAllModuleActions(state: PermissionEditorState, moduleKey: string): PermissionEditorState {
  return enableModule(state, moduleKey)
}

/** "Clear module permissions" (spec §15). */
export function clearModulePermissions(state: PermissionEditorState, moduleKey: string): PermissionEditorState {
  return disableModule(state, moduleKey)
}

/** Presets are shortcuts over real keys (spec §16) — the admin can keep editing. */
export function applyPreset(
  state: PermissionEditorState,
  preset: "basic" | "full" | "legacy",
  clinicFeatures: Record<string, boolean>
): PermissionEditorState {
  if (state.mode !== "CUSTOM") return state
  if (preset === "basic") {
    return { ...state, granted: new Set(RECEPTIONIST_BASIC_PRESET_KEYS) }
  }
  if (preset === "full") {
    return { ...state, granted: new Set(grantableActionKeys(clinicFeatures)) }
  }
  return { ...state, granted: new Set(RECEPTIONIST_LEGACY_PERMISSION_KEYS) }
}

/** "Clear all custom selections with confirmation" happens in the UI; state = empty. */
export function clearAllCustomSelections(state: PermissionEditorState): PermissionEditorState {
  return { ...state, granted: new Set() }
}

export function setMode(state: PermissionEditorState, mode: EditorMode): PermissionEditorState {
  if (mode === state.mode) return state
  if (mode === "LEGACY") {
    return { ...state, mode, granted: new Set() }
  }
  // switching to CUSTOM starts from the legacy default (reviewable before save)
  return { ...state, mode, granted: new Set(RECEPTIONIST_LEGACY_PERMISSION_KEYS) }
}

/** Summary line: "This Receptionist can access N modules and perform M actions." */
export function summarizeSelection(
  state: PermissionEditorState,
  clinicFeatures: Record<string, boolean>
): { modules: number; actions: number } {
  const available = new Set(availableModuleKeys(clinicFeatures))
  const modules = new Set<string>()
  let actions = 0
  for (const m of RECEPTIONIST_PERMISSION_MODULES) {
    if (!available.has(m.key)) continue
    const enabled = m.actions.filter(a => state.granted.has(a.key))
    if (enabled.length > 0) {
      modules.add(m.key)
      actions += enabled.length
    }
  }
  return { modules: modules.size, actions }
}

/** Search filter helper (spec §15): match module label/description/action labels. */
export function searchMatches(query: string): Set<string> {
  const q = query.trim().toLowerCase()
  const result = new Set<string>()
  if (!q) return result
  for (const m of RECEPTIONIST_PERMISSION_MODULES) {
    if (
      m.label.toLowerCase().includes(q) ||
      m.description.toLowerCase().includes(q) ||
      m.actions.some(a => a.label.toLowerCase().includes(q) || a.description.toLowerCase().includes(q))
    ) {
      result.add(m.key)
    }
  }
  return result
}
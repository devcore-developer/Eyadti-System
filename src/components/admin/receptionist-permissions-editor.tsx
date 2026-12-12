"use client"

// src/components/admin/receptionist-permissions-editor.tsx
//
// Task 3 Part 3 (spec §15/§16/§28) — professional permission matrix for
// Receptionist accounts. Used in TWO modes:
//   - mode="create": embedded in the user creation form; state is lifted to
//     the parent through onStateChange and submitted with the account.
//   - mode="edit": standalone (Staff Management → Receptionist → Manage
//     Permissions); saves via updateReceptionistPermissions.
//
// Bound by clinic feature entitlements (spec §12/§23): a module whose clinic
// feature is disabled for THIS clinic is never shown, so a Clinic ADMIN can
// never grant what the Super Admin disabled. Doctor-only clinical actions and
// admin capabilities are simply absent from the catalog (spec §13.F/§13.H).

import { useMemo, useState, useEffect, useCallback, useTransition } from "react"
import {
  RECEPTIONIST_PERMISSION_MODULES,
} from "@/lib/permissions/receptionist-catalog"
import {
  createInitialEditorState,
  toggleModule,
  toggleAction,
  enableModule,
  disableModule,
  applyPreset,
  clearAllCustomSelections,
  setMode,
  summarizeSelection,
  searchMatches,
  availableModuleKeys,
  grantableActionKeys,
  type EditorMode,
  type PermissionEditorState,
} from "@/lib/permissions/receptionist-state"
import { updateReceptionistPermissions, resetReceptionistPermissions } from "@/lib/actions/user-permissions"
import { useRouter } from "next/navigation"
import { ChevronDown, ChevronRight, Search, RotateCcw, ShieldCheck, Loader2 } from "lucide-react"

export interface ReceptionistPermissionsEditorProps {
  targetUser: { id: string; name: string; email: string }
  initialMode: EditorMode
  initialGrantedKeys: string[]
  clinicFeatures: Record<string, boolean>
  mode: "create" | "edit"
  /** create-mode callback: parent form receives the payload to submit */
  onStateChange?: (payload: { mode: EditorMode; grantedKeys: string[] }) => void
  /** create-mode: compact rendering inside the account form */
  compact?: boolean
}

function sortKeys(keys: Set<string>): string {
  return [...keys].sort().join("|")
}

export function ReceptionistPermissionsEditor({
  targetUser,
  initialMode,
  initialGrantedKeys,
  clinicFeatures,
  mode,
  onStateChange,
  compact = false,
}: ReceptionistPermissionsEditorProps) {
  const router = useRouter()
  const [state, setState] = useState<PermissionEditorState>(() =>
    createInitialEditorState(initialMode, initialGrantedKeys)
  )
  const [query, setQuery] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const available = useMemo(() => availableModuleKeys(clinicFeatures), [clinicFeatures])
  const grantable = useMemo(() => grantableActionKeys(clinicFeatures), [clinicFeatures])
  const matchingModules = useMemo(() => searchMatches(query), [query])

  const initialStateKey = useMemo(
    () => (initialMode === "CUSTOM" ? sortKeys(new Set(initialGrantedKeys.filter(k => grantable.has(k)))) : "LEGACY"),
    [initialMode, initialGrantedKeys, grantable]
  )
  const currentStateKey =
    state.mode === "CUSTOM" ? sortKeys(new Set([...state.granted].filter(k => grantable.has(k)))) : "LEGACY"
  const isDirty = currentStateKey !== initialStateKey

  // create-mode: lift state to the parent form on every change
  useEffect(() => {
    if (mode === "create" && onStateChange) {
      onStateChange({ mode: state.mode, grantedKeys: [...state.granted] })
    }
  }, [state, mode, onStateChange])

  // unsaved-changes protection (spec §28) — edit mode only
  useEffect(() => {
    if (mode !== "edit") return
    const handler = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault()
        e.returnValue = ""
      }
    }
    window.addEventListener("beforeunload", handler)
    return () => window.removeEventListener("beforeunload", handler)
  }, [isDirty, mode])

  const summary = useMemo(() => summarizeSelection(state, clinicFeatures), [state, clinicFeatures])

  const confirmLeave = useCallback(() => {
    if (mode === "edit" && isDirty) {
      return window.confirm("You have unsaved permission changes. Discard them?")
    }
    return true
  }, [mode, isDirty])

  function handleSave() {
    setError(null)
    setSuccessMessage(null)
    startTransition(async () => {
      const result = await updateReceptionistPermissions(
        targetUser.id,
        state.mode,
        state.mode === "CUSTOM" ? [...state.granted] : []
      )
      if (result.success) {
        setSuccessMessage(result.message || "Permissions updated.")
        router.refresh()
      } else {
        setError(result.error || "Failed to update permissions.")
      }
    })
  }

  function handleResetToDefault() {
    if (!window.confirm("Reset this Receptionist to the default receptionist permissions?")) return
    setError(null)
    setSuccessMessage(null)
    startTransition(async () => {
      const result = await resetReceptionistPermissions(targetUser.id)
      if (result.success) {
        setSuccessMessage(result.message || "Permissions reset.")
        router.refresh()
      } else {
        setError(result.error || "Failed to reset permissions.")
      }
    })
  }

  const visibleModules = RECEPTIONIST_PERMISSION_MODULES.filter(m => available.includes(m.key))

  return (
    <div className="space-y-4">
      {/* ── Header: mode switcher + presets + search ── */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border border-gray-300 dark:border-white/10 overflow-hidden text-xs font-medium">
          <button
            type="button"
            onClick={() => setState(s => setMode(s, "LEGACY"))}
            className={`px-3 py-1.5 ${state.mode === "LEGACY"
              ? "bg-blue-600 text-white"
              : "bg-white dark:bg-transparent text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5"}`}
          >
            Default (role permissions)
          </button>
          <button
            type="button"
            onClick={() => setState(s => setMode(s, "CUSTOM"))}
            className={`px-3 py-1.5 ${state.mode === "CUSTOM"
              ? "bg-blue-600 text-white"
              : "bg-white dark:bg-transparent text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5"}`}
          >
            Custom permissions
          </button>
        </div>

        {state.mode === "CUSTOM" && (
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-gray-400 dark:text-gray-500">Presets:</span>
            <button type="button" onClick={() => setState(s => applyPreset(s, "basic", clinicFeatures))}
              className="rounded border border-gray-300 dark:border-white/10 px-2 py-1 hover:bg-gray-50 dark:hover:bg-white/5">
              Basic (view only)
            </button>
            <button type="button" onClick={() => setState(s => applyPreset(s, "full", clinicFeatures))}
              className="rounded border border-gray-300 dark:border-white/10 px-2 py-1 hover:bg-gray-50 dark:hover:bg-white/5">
              Full
            </button>
            <button type="button" onClick={() => setState(s => applyPreset(s, "legacy", clinicFeatures))}
              className="rounded border border-gray-300 dark:border-white/10 px-2 py-1 hover:bg-gray-50 dark:hover:bg-white/5">
              Role default
            </button>
            <button type="button"
              onClick={() => {
                if (window.confirm("Clear all custom selections? This receptionist will have no module access until you save.")) {
                  setState(s => clearAllCustomSelections(s))
                }
              }}
              className="rounded border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 px-2 py-1 hover:bg-red-50 dark:hover:bg-red-500/10">
              Clear all
            </button>
          </div>
        )}

        <div className="relative ms-auto">
          <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search permissions…"
            className="h-8 w-52 rounded-md border border-gray-300 dark:border-white/10 bg-white dark:bg-white/5 pl-7 pr-2 text-xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
      </div>

      {state.mode === "LEGACY" && (
        <p className="rounded-md bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 p-3 text-xs text-blue-700 dark:text-blue-300">
          This account uses the standard receptionist role permissions — the same access every receptionist
          has always had. Switch to <strong>Custom permissions</strong> to configure this account individually.
        </p>
      )}

      {/* ── Module cards ── */}
      <div className={`space-y-3 ${compact ? "" : ""}`}>
        {visibleModules.map(module => {
          const isMatch = query.trim() === "" || matchingModules.has(module.key)
          if (!isMatch) return null
          const moduleEnabled = module.actions.some(a => state.granted.has(a.key))
          const expanded = state.expandedModules.includes(module.key) || query.trim() !== ""

          return (
            <div key={module.key}
              className={`rounded-lg border ${moduleEnabled
                ? "border-blue-200 dark:border-blue-500/30 bg-blue-50/40 dark:bg-blue-500/5"
                : "border-gray-200 dark:border-white/10 bg-white dark:bg-white/[0.03]"}`}>
              <div className="flex items-center gap-3 p-3">
                <button type="button" onClick={() => setState(s => toggleModule(s, module.key))}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                  aria-expanded={expanded}>
                  {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-gray-800 dark:text-gray-100">{module.label}</span>
                    {module.featureKey && (
                      <span className="rounded bg-gray-100 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-gray-500 dark:text-gray-400">
                        clinic feature required
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-gray-500 dark:text-gray-400">{module.description}</p>
                </div>

                {state.mode === "CUSTOM" ? (
                  <div className="flex items-center gap-2 shrink-0">
                    {!moduleEnabled ? (
                      <button type="button"
                        onClick={() => setState(s => enableModule(s, module.key))}
                        className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700">
                        Enable access
                      </button>
                    ) : (
                      <>
                        <button type="button"
                          onClick={() => setState(s => enableModule(s, module.key))}
                          className="rounded-md border border-gray-300 dark:border-white/10 px-2 py-1 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5">
                          Select all
                        </button>
                        <button type="button"
                          onClick={() => setState(s => disableModule(s, module.key))}
                          className="rounded-md border border-gray-300 dark:border-white/10 px-2 py-1 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5">
                          Clear
                        </button>
                        <button type="button"
                          onClick={() => setState(s => disableModule(s, module.key))}
                          className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700">
                          Disable access
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  <span className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-semibold ${
                    moduleEnabled
                      ? "bg-emerald-100 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      : "bg-gray-100 dark:bg-white/10 text-gray-500 dark:text-gray-400"
                  }`}>
                    {moduleEnabled ? "DEFAULT" : "NOT PART OF ROLE"}
                  </span>
                )}
              </div>

              {/* Actions */}
              {expanded && (
                <div className="border-t border-gray-100 dark:border-white/5 px-3 pb-3 pt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {module.actions.map(action => {
                    const checked = state.granted.has(action.key)
                    const disabled = state.mode !== "CUSTOM" || (!moduleEnabled && false)
                    return (
                      <label key={action.key}
                        className={`flex cursor-pointer items-start gap-2 rounded-md p-2 text-xs ${
                          checked ? "bg-white dark:bg-white/5" : "hover:bg-gray-50 dark:hover:bg-white/5"
                        }`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={() => setState(s => toggleAction(s, action.key))}
                          className="mt-0.5 h-3.5 w-3.5 rounded border-gray-300 dark:border-white/20"
                        />
                        <span className="min-w-0">
                          <span className="block font-medium text-gray-700 dark:text-gray-200">{action.label}</span>
                          <span className="block text-[11px] leading-snug text-gray-400 dark:text-gray-500">{action.description}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* ── Summary (spec §28 — computed from actual selections) ── */}
      <div className="flex items-center gap-2 rounded-md bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 p-3 text-xs text-gray-600 dark:text-gray-300">
        <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        {state.mode === "LEGACY" ? (
          <span>
            This Receptionist can access the standard receptionist modules and actions
            (the current role behavior).
          </span>
        ) : (
          <span>
            This Receptionist can access <strong>{summary.modules}</strong>{" "}
            {summary.modules === 1 ? "module" : "modules"} and perform{" "}
            <strong>{summary.actions}</strong> {summary.actions === 1 ? "action" : "actions"}.
          </span>
        )}
      </div>

      {error && (
        <div className="rounded-md bg-red-50 dark:bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-400">{error}</div>
      )}
      {successMessage && (
        <div className="rounded-md bg-emerald-50 dark:bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-400">{successMessage}</div>
      )}

      {/* ── Footer actions: edit mode only (create mode submits with the form) ── */}
      {mode === "edit" && (
        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleSave}
            disabled={isPending}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
          >
            {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Permissions
          </button>
          <button
            type="button"
            onClick={handleResetToDefault}
            disabled={isPending}
            className="rounded-md border border-gray-300 dark:border-white/10 px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5 flex items-center gap-2"
          >
            <RotateCcw className="h-4 w-4" />
            Reset to default
          </button>
          {isDirty && (
            <span className="text-xs text-amber-600 dark:text-amber-400">Unsaved changes</span>
          )}
        </div>
      )}
    </div>
  )
}
"use client"

// src/components/admin/user-form.tsx
// Task 3 Part 2 — role-driven account form:
//   DOCTOR        → unchanged (doctor fields incl. specialty/degree/image)
//   RECEPTIONIST  → no specialization, no doctor profile image, no degree;
//                   shows the Receptionist Permissions section (spec §7/§12)
//   ADMIN         → unchanged workflow + optional "This administrator is also
//                   a doctor" checkbox that reveals the doctor fields (spec §27);
//                   when unchecked, no doctor capability is created (spec §7)
// Server-side stripping in src/actions/admin.ts mirrors every rule here, so
// stale client values can never create a doctor-like Receptionist account.

import { useTransition, useState, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { createUser, updateUser } from "@/actions/admin"
import type { ActionResult } from "@/types"
import { Role } from "@prisma/client"
import { Building2, Check, Upload, Loader2, User } from "lucide-react"
import { cn } from "@/lib/utils"
import { ReceptionistPermissionsEditor } from "@/components/admin/receptionist-permissions-editor"
import type { EditorMode } from "@/lib/permissions/receptionist-state"

type Branch = { id: string; name: string; code: string }

type UserData = {
  id?: string
  name: string
  email: string
  role: Role
  image?: string | null
  specialty?: string | null
  degree?: string | null
  isDoctor?: boolean | null
}

type Props = {
  user?: UserData
  branches?: Branch[]
  userBranchIds?: string[]
  readOnlyRole?: boolean
  /** clinic feature map — bounds which permission modules can be granted (spec §12) */
  clinicFeatures?: Record<string, boolean>
}

const emptyPermissionsPayload = { mode: "LEGACY" as EditorMode, grantedKeys: [] as string[] }

export function UserForm({ user, branches = [], userBranchIds = [], readOnlyRole = false, clinicFeatures = {} }: Props) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})
  const [selectedBranches, setSelectedBranches] = useState<string[]>(userBranchIds)
  const [currentRole, setCurrentRole] = useState<Role>(user?.role ?? Role.RECEPTIONIST)

  // Profile Image Upload State
  const [imageUrl, setImageUrl] = useState(user?.image || "")
  const [isUploading, setIsUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // ── Task 3 Part 2 ──
  const isEdit = !!user?.id
  const isAdmin = currentRole === Role.ADMIN
  const isDoctorRole = currentRole === Role.DOCTOR
  const isReceptionist = currentRole === Role.RECEPTIONIST
  const [adminIsAlsoDoctor, setAdminIsAlsoDoctor] = useState<boolean>(user?.isDoctor ?? false)
  // shows doctor fields for ADMIN while the checkbox is on
  const showDoctorFields = isDoctorRole || (isAdmin && adminIsAlsoDoctor)
  const [permissionsPayload, setPermissionsPayload] =
    useState<{ mode: EditorMode; grantedKeys: string[] }>(emptyPermissionsPayload)

  useEffect(() => {
    if (isAdmin) {
      setSelectedBranches(branches.map(b => b.id))
    }
  }, [isAdmin, branches])

  // Task 3 Part 2 (spec §27): switching roles must not leak stale values.
  useEffect(() => {
    if (isReceptionist) {
      setImageUrl("")
      setAdminIsAlsoDoctor(false)
    }
  }, [isReceptionist])

  function handleResult(result: ActionResult) {
    if (!result.success) {
      setError(result.error || "Something went wrong")
      setFieldErrors(result.fieldErrors || {})
    } else {
      router.push("/admin/users")
      router.refresh()
    }
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Only JPG, PNG, and WebP images are allowed.")
      return
    }

    if (file.size > 2 * 1024 * 1024) {
      setError("Image size must be less than 2MB.")
      return
    }

    setIsUploading(true)
    setError(null)
    
    try {
      const formData = new FormData()
      formData.append("file", file)
      
      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      })
      
      const data = await res.json()
      
      if (res.ok && data.url) {
        setImageUrl(data.url)
      } else {
        setError(data.error || "Failed to upload image.")
      }
    } catch {
      setError("Network error while uploading image.")
    } finally {
      setIsUploading(false)
      // Reset input so the same file can be selected again
      if (fileInputRef.current) fileInputRef.current.value = ""
    }
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setFieldErrors({})
    
    const formData = new FormData(e.currentTarget)
    
    // Append image URL
    formData.set("image", imageUrl)
    
    // ── Task 3 Part 2 ──
    formData.set("isDoctor", isAdmin && adminIsAlsoDoctor ? "true" : "false")
    if (isReceptionist) {
      // Doctor-specific fields are never submitted for receptionists.
      formData.set("image", "")
      formData.set("specialty", "")
      formData.set("degree", "")
      formData.set("isDoctor", "false")
      formData.set("permissions", JSON.stringify(permissionsPayload))
    } else {
      formData.delete("permissions")
    }
    
    formData.delete('branchIds')
    selectedBranches.forEach(id => formData.append('branchIds', id))

    startTransition(async () => {
      if (isEdit && user?.id) {
        const result = await updateUser(user.id, formData)
        handleResult(result)
      } else {
        const result = await createUser(formData)
        handleResult(result)
      }
    })
  }

  function toggleBranch(branchId: string) {
    if (isAdmin) return
    setSelectedBranches(prev => 
      prev.includes(branchId) 
        ? prev.filter(id => id !== branchId) 
        : [...prev, branchId]
    )
  }

  function fieldError(name: string): string | undefined {
    return fieldErrors[name]?.[0]
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl space-y-5">
      {error && (
        <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</div>
      )}

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="name" className="block text-sm font-medium text-gray-700">
            Full Name <span className="text-red-500">*</span>
          </label>
          <input
            id="name"
            name="name"
            type="text"
            defaultValue={user?.name ?? ""}
            required
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          {fieldError("name") && <p className="mt-1 text-xs text-red-600">{fieldError("name")}</p>}
        </div>

        <div>
          <label htmlFor="email" className="block text-sm font-medium text-gray-700">
            Email <span className="text-red-500">*</span>
          </label>
          <input
            id="email"
            name="email"
            type="email"
            defaultValue={user?.email ?? ""}
            required
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          {fieldError("email") && <p className="mt-1 text-xs text-red-600">{fieldError("email")}</p>}
        </div>

        <div>
          <label htmlFor="password" className="block text-sm font-medium text-gray-700">
            Password {!isEdit && <span className="text-red-500">*</span>}
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required={!isEdit}
            placeholder={isEdit ? "Leave blank to keep current" : ""}
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          {fieldError("password") && <p className="mt-1 text-xs text-red-600">{fieldError("password")}</p>}
        </div>

        <div>
          <label htmlFor="role" className="block text-sm font-medium text-gray-700">
            Role <span className="text-red-500">*</span>
          </label>
          <select
            id="role"
            name="role"
            defaultValue={user?.role ?? ""}
            required
            disabled={readOnlyRole}
            onChange={(e) => setCurrentRole(e.target.value as Role)}
            className={cn(
              "mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500",
              readOnlyRole && "bg-gray-100 text-gray-500 cursor-not-allowed"
            )}
          >
            <option value="">Select Role...</option>
            <option value={Role.ADMIN}>Admin</option>
            <option value={Role.DOCTOR}>Doctor</option>
            <option value={Role.RECEPTIONIST}>Receptionist</option>
          </select>
          {readOnlyRole && (
            <p className="mt-1 text-xs text-gray-500">Only administrators can change roles.</p>
          )}
          {fieldError("role") && <p className="mt-1 text-xs text-red-600">{fieldError("role")}</p>}
        </div>
      </div>

      {/* ── Task 3 Part 2: ADMIN + DOCTOR capability (spec §27) ── */}
      {isAdmin && (
        <div className="rounded-md border border-gray-200 bg-gray-50 p-4">
          <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
            <input
              type="checkbox"
              checked={adminIsAlsoDoctor}
              disabled={readOnlyRole}
              onChange={(e) => setAdminIsAlsoDoctor(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300"
            />
            This administrator is also a doctor
          </label>
          <p className="mt-1 text-xs text-gray-500">
            When enabled, doctor profile fields appear and the account keeps all administrator permissions
            while being selectable as a responsible doctor.
          </p>
        </div>
      )}

      {/* Profile Details Section */}
      <div className="border-t border-gray-200 pt-5">
        <h3 className="text-sm font-medium text-gray-900 mb-3">
          Profile Details
          {isReceptionist && (
            <span className="ms-2 rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-500">
              receptionist account
            </span>
          )}
        </h3>
        
        {/* Profile Image Upload — hidden for RECEPTIONIST (spec §7) */}
        {showDoctorFields || isAdmin ? (
          <div className="mb-5">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Profile Image
            </label>
            <input type="hidden" name="image" value={imageUrl} />
            <div className="flex items-center gap-4">
              <div className="relative h-20 w-20 rounded-full border-2 border-dashed border-gray-300 overflow-hidden bg-gray-50 flex items-center justify-center shrink-0">
                {imageUrl ? (
                  <img src={imageUrl} alt="Profile" className="w-full h-full object-cover" />
                ) : (
                  <User className="h-8 w-8 text-gray-300" />
                )}
              </div>
              <div className="flex flex-col gap-2">
                <input
                  type="file"
                  ref={fileInputRef}
                  className="hidden"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleImageUpload}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 flex items-center gap-2 w-fit"
                >
                  {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  {imageUrl ? "Change Image" : "Upload Image"}
                </button>
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageUrl("")}
                    className="text-xs text-red-600 hover:underline w-fit"
                  >
                    Remove image
                  </button>
                )}
                <p className="text-[10px] text-gray-500">JPG, PNG, WebP. Max 2MB.</p>
              </div>
            </div>
          </div>
        ) : null}

        {/* Specialty & Degree — doctor fields only (hidden for RECEPTIONIST, spec §7) */}
        {showDoctorFields && (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="specialty" className="block text-sm font-medium text-gray-700">
                Specialty
              </label>
              <input
                id="specialty"
                name="specialty"
                type="text"
                defaultValue={user?.specialty ?? ""}
                placeholder="e.g. Cardiology, Dentistry"
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label htmlFor="degree" className="block text-sm font-medium text-gray-700">
                Academic Degree
              </label>
              <input
                id="degree"
                name="degree"
                type="text"
                defaultValue={user?.degree ?? ""}
                placeholder="e.g. MBBS, MD, PhD"
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>
        )}
      </div>

      {/* ── Task 3 Part 3: Receptionist Permissions (creation-time, spec §12) ── */}
      {isReceptionist && !readOnlyRole && (
        <div className="border-t border-gray-200 pt-5">
          <h3 className="text-sm font-medium text-gray-900 mb-1">Receptionist Permissions</h3>
          <p className="text-xs text-muted-foreground mb-3">
            Choose exactly which features and operations this receptionist account can access.
            You can change this later from Staff Management → Edit → Manage Permissions.
          </p>
          <input type="hidden" name="permissions" value={JSON.stringify(permissionsPayload)} />
          <ReceptionistPermissionsEditor
            mode="create"
            compact
            targetUser={{ id: user?.id ?? "new", name: user?.name ?? "", email: user?.email ?? "" }}
            initialMode="LEGACY"
            initialGrantedKeys={[]}
            clinicFeatures={clinicFeatures}
            onStateChange={(payload) => setPermissionsPayload(payload)}
          />
        </div>
      )}

      {/* Branch Access */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Branch Access <span className="text-red-500">*</span>
        </label>
        {isAdmin ? (
          <div className="p-3 bg-blue-50 text-blue-700 text-sm rounded-md border border-blue-200">
            Admins automatically have access to all branches.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 p-3 border rounded-md bg-gray-50 max-h-48 overflow-y-auto">
            {branches.map((branch) => (
              <div
                key={branch.id}
                onClick={() => toggleBranch(branch.id)}
                className={`flex items-center gap-2 p-2 rounded-md cursor-pointer transition-colors ${
                  selectedBranches.includes(branch.id) 
                    ? 'bg-blue-50 border border-blue-200 text-blue-700' 
                    : 'bg-white border border-gray-200 hover:bg-gray-100 text-gray-700'
                }`}
              >
                <div className={`h-4 w-4 rounded border flex items-center justify-center ${
                  selectedBranches.includes(branch.id) ? 'bg-blue-600 border-blue-600' : 'border-gray-300'
                }`}>
                  {selectedBranches.includes(branch.id) && <Check className="h-3 w-3 text-white" />}
                </div>
                <Building2 className="h-4 w-4" />
                <span className="text-sm font-medium">{branch.name}</span>
              </div>
            ))}
            {branches.length === 0 && (
              <p className="col-span-2 text-sm text-gray-500 text-center py-4">No branches available</p>
            )}
          </div>
        )}
        {fieldError("branchIds") && <p className="mt-1 text-xs text-red-600">{fieldError("branchIds")}</p>}
      </div>

      <div className="flex items-center gap-3 pt-2">
        <button type="submit" disabled={isPending} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
          {isPending ? "Saving..." : isEdit ? "Update User" : "Create User"}
        </button>
        <button type="button" onClick={() => router.back()} className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
          Cancel
        </button>
      </div>
    </form>
  )
}
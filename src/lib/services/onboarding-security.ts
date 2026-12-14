// src/lib/services/onboarding-security.ts
//
// Security primitives for the public Doctor Onboarding Portal.
//
//  - Tokens: 256-bit cryptographically random values, shared ONLY inside
//    the secret link (/onboard/<raw-token>). The database stores the
//    SHA-256 hash of the token — the raw value is never persisted.
//  - Validation: constant-time hash comparison + expiry/revocation checks.
//  - Rate limiting: lightweight in-memory sliding window per IP+route.
//    Suitable for the single-node deployment Nexora runs on; if the app is
//    ever scaled horizontally, back this with Redis using the same interface.

import { createHash, randomBytes, timingSafeEqual } from "crypto"
import type { Prisma } from "@prisma/client"

// ── Token generation / hashing ────────────────────────────────────

export function generateOnboardingToken(): string {
  // 32 random bytes → 43-char unpadded base64url string (256 bits of entropy)
  return randomBytes(32).toString("base64url")
}

export function hashOnboardingToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex")
}

export function isValidTokenFormat(rawToken: string): boolean {
  // base64url, 43 chars for 32 bytes — tolerate + be strict enough to
  // reject DB-injection-shaped strings before we hash them.
  return /^[A-Za-z0-9_-]{40,64}$/.test(rawToken)
}

export function safeTokenHashEquals(storedHex: string, rawToken: string): boolean {
  const computed = Buffer.from(hashOnboardingToken(rawToken), "hex")
  let stored: Buffer
  try {
    stored = Buffer.from(storedHex, "hex")
  } catch {
    return false
  }
  if (stored.length !== computed.length) return false
  return timingSafeEqual(stored, computed)
}

// ── In-memory sliding-window rate limiter ─────────────────────────

interface RateLimitEntry {
  timestamps: number[]
}

const buckets = new Map<string, RateLimitEntry>()
let lastCleanup = Date.now()

function cleanupIfNeeded() {
  const now = Date.now()
  if (now - lastCleanup < 60_000) return
  lastCleanup = now
  for (const [key, entry] of buckets) {
    entry.timestamps = entry.timestamps.filter((t) => now - t < 10 * 60_000)
    if (entry.timestamps.length === 0) buckets.delete(key)
  }
}

export interface RateLimitResult {
  allowed: boolean
  retryAfterSeconds: number
}

/**
 * Sliding-window rate limit. `maxHits` per `windowMs` per key.
 * Keys should combine a route name + client IP.
 */
export function checkRateLimit(key: string, maxHits: number, windowMs: number): RateLimitResult {
  cleanupIfNeeded()
  const now = Date.now()
  const entry = buckets.get(key) || { timestamps: [] }
  entry.timestamps = entry.timestamps.filter((t) => now - t < windowMs)

  if (entry.timestamps.length >= maxHits) {
    const oldest = entry.timestamps[0]
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000))
    buckets.set(key, entry)
    return { allowed: false, retryAfterSeconds }
  }

  entry.timestamps.push(now)
  buckets.set(key, entry)
  return { allowed: true, retryAfterSeconds: 0 }
}

export const ONBOARDING_RATE_LIMITS = {
  // Public reads (wizard load / draft fetch)
  READ: { maxHits: 60, windowMs: 60_000 },
  // Public writes (save draft, submit, upload)
  WRITE: { maxHits: 12, windowMs: 60_000 },
} as const

// ── Client IP extraction ──────────────────────────────────────────

export async function getOnboardingClientIp(): Promise<string> {
  const { headers } = await import("next/headers")
  const h = await headers()
  const forwarded = h.get("x-forwarded-for")
  if (forwarded) return forwarded.split(",")[0].trim()
  return h.get("x-real-ip") || "unknown"
}

// ── Platform-level audit trail (best-effort) ──────────────────────
// auditLog rows are clinic-scoped (audit_logs.clinicId → clinic.id), but
// onboarding is a PLATFORM flow: at creation/review time there is no clinic
// row to reference, and no "SYSTEM" clinic row exists in the database —
// writing clinicId: "SYSTEM" violates audit_logs_clinicId_fkey.
// Strategy: try clinicId = null (satisfies the FK when the column is
// nullable); if the schema requires a non-null clinicId, skip the entry with
// a console warning. Audit logging must NEVER break the onboarding flow.
export async function logOnboardingAudit(entry: {
  userId?: string
  action: string
  entityType: string
  entityId?: string
  oldValues?: Record<string, unknown>
  newValues?: Record<string, unknown>
}): Promise<void> {
  try {
    const { prisma } = await import("@/lib/db")
    await prisma.auditLog.create({
      data: {
        clinicId: null,
        userId: entry.userId ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        oldValues: entry.oldValues ?? undefined,
        newValues: entry.newValues ?? undefined,
      } as unknown as Prisma.AuditLogUncheckedCreateInput,
    })
  } catch (auditError) {
    console.warn(
      "[onboarding] audit entry skipped — clinic-scoped audit_logs has no platform clinic:",
      auditError instanceof Error ? auditError.message : auditError
    )
  }
}
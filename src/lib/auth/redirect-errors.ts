// src/lib/auth/redirect-errors.ts
//
// Part 1 of Task 3 — fix the false "Something went wrong" flash on successful login.
//
// ROOT CAUSE (verified against the actual code, not assumed):
//   1. loginAction (src/actions/auth.ts) calls signIn("credentials", { redirectTo: "/dashboard" }).
//      In Auth.js v5 + Next.js App Router, a server-side redirect is implemented by
//      THROWING a control-flow error whose `digest` starts with "NEXT_REDIRECT".
//   2. loginAction correctly re-throws everything that is not an AuthError, so the
//      NEXT_REDIRECT control-flow error propagates out of the Server Action (this is
//      required — swallowing it would break the redirect).
//   3. On Next.js 16 the in-flight redirect ALSO surfaces on the client as a rejected
//      promise for `await loginAction(...)`. The login page's catch block treated ANY
//      rejection as a failure and called setError("Something went wrong. Please try
//      again."), painting the red banner for a fraction of a second before the router
//      completed the redirect to /dashboard.
//
// THE FIX: treat a NEXT_REDIRECT rejection as "success, navigation in flight".
// Real auth failures (AuthError → returned as a normal result, never thrown) and
// genuinely unexpected errors keep their existing, visible error handling.

/** digest prefix Next.js uses for redirect control-flow errors */
const NEXT_REDIRECT_DIGEST = "NEXT_REDIRECT";

/**
 * Detects the redirect control-flow error thrown by `redirect()` / `signIn({ redirectTo })`.
 * Client-safe: pure function, no imports, works on both server and client.
 */
export function isNextRedirectError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const digest = (error as { digest?: unknown }).digest;
  if (typeof digest !== "string") return false;
  return digest.startsWith(NEXT_REDIRECT_DIGEST);
}

/** Shape returned by a redirect error digest: "NEXT_REDIRECT;replace;/dashboard;308;" */
export function redirectTargetFromDigest(error: unknown): string | null {
  if (!isNextRedirectError(error)) return null;
  const digest = (error as { digest: string }).digest;
  const parts = digest.split(";");
  // [NEXT_REDIRECT, replace|push, url, status, ...]
  return parts[2] ?? null;
}
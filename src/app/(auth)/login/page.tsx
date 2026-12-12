"use client"

import { useState } from "react"
import { Stethoscope, Mail, Lock, ArrowRight, Shield, Users, CalendarDays } from "lucide-react"
import { loginAction } from "@/actions/auth"
// ── Task 3 Part 1: false "Something went wrong" flash fix ──
import { isNextRedirectError } from "@/lib/auth/redirect-errors"

export default function LoginPage() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const result = await loginAction(email, password)
      
      // لو وصلنا هنا وكان success، الـ redirect حصل من السيرفر
      // لو كان فيه error، نعرضه
      if (result && !result.success && result.error) {
        setError(result.error)
      }
    } catch (error) {
      // ── Task 3 Part 1 ─────────────────────────────────────────────
      // قبل الإصلاح: أي رفض للـ promise كان يعرض "Something went wrong".
      // على Next.js 16، الـ redirect الناتج من signIn({ redirectTo }) داخل
      // الـ Server Action بيصل للكلاينت كرفض للـ promise و digests يبدأ بـ
      // "NEXT_REDIRECT" — وده مش فشل تسجيل دخول، ده نجاح والملاحة جارية.
      // فشل حقيقي ببيانات غلط بيرجع كـ result عادي (مش exception) من
      // loginAction، فخط الأدمن/الباسورد الغلط لسه شغال زي ما هو.
      if (isNextRedirectError(error)) {
        return // تسجيل الدخول نجح — الملاحة لـ /dashboard جارية، مفيش أي خطأ
      }
      // لو وصلنا هنا، ده error حقيقي مش متوقع — يفضل ظاهر زي ما هو
      setError("Something went wrong. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen">
      {/* ── Left Panel: Brand & Illustration ── */}
      <div className="relative hidden w-1/2 overflow-hidden bg-gradient-to-br from-[hsl(172,66%,30%)] via-[hsl(172,66%,25%)] to-[hsl(222,47%,12%)] lg:flex lg:flex-col lg:justify-between">
        {/* Decorative Circles */}
        <div className="pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full bg-white/5" />
        <div className="pointer-events-none absolute -bottom-32 -right-32 h-[500px] w-[500px] rounded-full bg-white/5" />
        <div className="pointer-events-none absolute top-1/2 left-1/3 h-64 w-64 rounded-full bg-white/[0.03]" />

        {/* Top Logo */}
        <div className="relative z-10 p-12">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm">
              <Stethoscope className="h-6 w-6 text-white" />
            </div>
            <span className="text-2xl font-bold tracking-tight text-white">Nexora</span>
          </div>
        </div>

        {/* Center Content */}
        <div className="relative z-10 px-12">
          <h2 className="text-4xl font-bold leading-tight text-white">
            Manage your clinic<br />with confidence.
          </h2>
          <p className="mt-4 max-w-md text-lg text-white/70">
            Streamline appointments, patient records, and billing — all in one elegant system built for modern clinics.
          </p>

          {/* Feature Pills */}
          <div className="mt-10 flex flex-wrap gap-3">
            <div className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm text-white/90 backdrop-blur-sm">
              <CalendarDays className="h-4 w-4" /> Smart Scheduling
            </div>
            <div className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm text-white/90 backdrop-blur-sm">
              <Users className="h-4 w-4" /> Patient Records
            </div>
            <div className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm text-white/90 backdrop-blur-sm">
              <Shield className="h-4 w-4" /> Role-Based Access
            </div>
          </div>
        </div>

        {/* Bottom */}
        <div className="relative z-10 px-12 pb-12">
          <p className="text-sm text-white/40">© 2026 Nexora All rights reserved.</p>
        </div>
      </div>

      {/* ── Right Panel: Login Form ── */}
      <div className="flex w-full flex-col items-center justify-center bg-background px-6 lg:w-1/2">
        <div className="w-full max-w-md">
          {/* Mobile Logo */}
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary">
              <Stethoscope className="h-5 w-5 text-primary-foreground" />
            </div>
            <span className="text-xl font-bold text-foreground">Nexora</span>
          </div>

          <div className="animate-fade-in-up">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">
              Welcome back
            </h1>
            <p className="mt-2 text-muted-foreground">
              Sign in to your clinic dashboard to continue.
            </p>
          </div>

          {error && (
            <div className="mt-6 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-8 space-y-5 animate-fade-in-up" style={{ animationDelay: "0.1s" }}>
            {/* Email */}
            <div className="space-y-2">
              <label htmlFor="email" className="text-sm font-medium text-foreground">
                Email address
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-11 w-full rounded-lg border border-input bg-card pl-10 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 transition-[border-color,box-shadow]"
                  placeholder="doctor@clinic.com"
                />
              </div>
            </div>

            {/* Password */}
            <div className="space-y-2">
            <div className="flex justify-end">
              <a href="/forgot-password" className="text-sm text-primary hover:underline">
                Forgot password?
              </a>
            </div>  
              <label htmlFor="password" className="text-sm font-medium text-foreground">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="password"
                  name="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 w-full rounded-lg border border-input bg-card pl-10 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 transition-[border-color,box-shadow]"
                  placeholder="••••••••"
                />
              </div>
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={loading}
              className="group flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-semibold text-primary-foreground transition-all hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Signing in...
                </span>
              ) : (
                <>
                  Sign in
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </>
              )}
            </button>
          </form>

          {/* Signup Link */}
          <div className="mt-6 text-center text-sm text-muted-foreground">
            Don&apos;t have an account?{" "}
            <a href="/signup" className="font-semibold text-primary hover:underline">
              Sign up
            </a>
          </div>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            Protected by enterprise-grade security. <br className="sm:hidden" />
            Your data is always encrypted.
          </p>
        </div>
      </div>
    </div>
  )
}
# Nexora Onboarding Review Collector
# Save/run from the Nexora project root. Collects source only; never reads .env values.

$ErrorActionPreference = "Stop"
$Root = (Get-Location).Path
$Out = Join-Path $Root "onboarding-review-bundles"
New-Item -ItemType Directory -Force -Path $Out | Out-Null

$Excluded = @("\node_modules\", "\.next\", "\.git\", "\.vercel\", "\dist\", "\build\", "\coverage\", "\onboarding-review-bundles\")
function IsExcluded([string]$Path) {
    $p = $Path.Replace("/", "\")
    foreach ($x in $Excluded) { if ($p -like "*$x*") { return $true } }
    return $false
}
function Add-File([System.Collections.Generic.List[string]]$Lines, [string]$Rel) {
    $Full = Join-Path $Root $Rel
    if (-not (Test-Path -LiteralPath $Full -PathType Leaf)) {
        $Lines.Add("[MISSING] $Rel"); return
    }
    $Resolved = (Resolve-Path -LiteralPath $Full).Path
    if (IsExcluded $Resolved) { return }
    $Lines.Add("")
    $Lines.Add(("=" * 96))
    $Lines.Add("FILE: $Rel")
    $Lines.Add(("=" * 96))
    try { $Lines.Add((Get-Content -LiteralPath $Full -Raw -ErrorAction Stop)) }
    catch { $Lines.Add("[READ ERROR] $($_.Exception.Message)") }
}
function Get-FilesByName([string[]]$Roots, [string[]]$Patterns) {
    $result = New-Object System.Collections.Generic.List[string]
    foreach ($r in $Roots) {
        $p = Join-Path $Root $r
        if (-not (Test-Path -LiteralPath $p)) { continue }
        Get-ChildItem -LiteralPath $p -Recurse -File -ErrorAction SilentlyContinue |
            Where-Object { -not (IsExcluded $_.FullName) } | ForEach-Object {
                foreach ($pattern in $Patterns) {
                    if ($_.Name -like $pattern) {
                        $rel = $_.FullName.Substring($Root.Length).TrimStart('\')
                        if (-not $result.Contains($rel)) { $result.Add($rel) }
                        break
                    }
                }
            }
    }
    return $result
}
function Get-FilesByText([string[]]$Roots, [string[]]$Patterns, [int]$Limit = 30) {
    $result = New-Object System.Collections.Generic.List[string]
    foreach ($r in $Roots) {
        $p = Join-Path $Root $r
        if (-not (Test-Path -LiteralPath $p)) { continue }
        $files = Get-ChildItem -LiteralPath $p -Recurse -File -Include *.ts,*.tsx,*.js,*.jsx,*.prisma -ErrorAction SilentlyContinue |
            Where-Object { -not (IsExcluded $_.FullName) }
        foreach ($f in $files) {
            if ($result.Count -ge $Limit) { break }
            if (Select-String -LiteralPath $f.FullName -Pattern $Patterns -Quiet -ErrorAction SilentlyContinue) {
                $rel = $f.FullName.Substring($Root.Length).TrimStart('\')
                if (-not $result.Contains($rel)) { $result.Add($rel) }
            }
        }
    }
    return $result
}
function Save-Bundle([string]$Name, [System.Collections.Generic.List[string]]$Lines) {
    $target = Join-Path $Out $Name
    Set-Content -LiteralPath $target -Value $Lines -Encoding UTF8
    Write-Host ("{0} -> {1:N1} KB" -f $Name, ((Get-Item $target).Length / 1KB)) -ForegroundColor Green
}

# 1. Foundations
$A = New-Object 'System.Collections.Generic.List[string]'
$A.Add("NEXORA REVIEW - 1 FOUNDATIONS | ROOT: $Root")
$base = @(
 "prisma/schema.prisma","src/lib/password.ts","src/lib/auth.ts","src/lib/session.ts",
 "middleware.ts","src/middleware.ts","src/app/middleware.ts","auth.ts","src/auth.ts",
 "src/lib/db.ts","prisma.config.ts"
)
foreach ($f in $base) { Add-File $A $f }
$authFiles = Get-FilesByName @("src","app") @("*auth*.ts","*auth*.tsx","*session*.ts","*session*.tsx","*password*.ts","*password*.tsx","*middleware*.ts")
foreach ($f in $authFiles) { if ($base -notcontains $f) { Add-File $A $f } }
Save-Bundle "bundle-1-foundations.txt" $A

# 2. Login, provisioning, email
$B = New-Object 'System.Collections.Generic.List[string]'
$B.Add("NEXORA REVIEW - 2 LOGIN / PROVISIONING / EMAIL")
$login = @(
 "src/app/login/page.tsx","src/app/(auth)/login/page.tsx",
 "src/app/api/auth/login/route.ts","src/app/api/auth/[...nextauth]/route.ts",
 "src/lib/email.ts","src/lib/mailer.ts","src/lib/services/email.ts",
 "src/lib/services/mailer.ts","src/actions/admin.ts"
)
foreach ($f in $login) { Add-File $B $f }
$provText = Get-FilesByText @("src") @("createClinic","provision","send.*email","send.*invitation","invitation","verification","SUPER_ADMIN") 40
$provNames = Get-FilesByName @("src") @("*clinic*.ts","*clinic*.tsx","*tenant*.ts","*tenant*.tsx","*invite*.ts","*invite*.tsx","*email*.ts","*email*.tsx","*admin*.ts","*admin*.tsx","*provision*.ts","*provision*.tsx")
foreach ($f in @($provText) + @($provNames) | Select-Object -Unique) { if ($login -notcontains $f) { Add-File $B $f } }
Save-Bundle "bundle-2-login-provisioning-email.txt" $B

# 3. UI, API, public portal patterns, upload and rate limiting
$C = New-Object 'System.Collections.Generic.List[string]'
$C.Add("NEXORA REVIEW - 3 PUBLIC PORTAL / UI / API")
$ui = @(
 "src/app/globals.css","src/app/layout.tsx","tailwind.config.ts","tailwind.config.js","tailwind.config.mjs",
 "src/components/ui/button.tsx","src/components/ui/input.tsx","src/components/ui/card.tsx",
 "src/components/ui/dialog.tsx","src/components/ui/badge.tsx","src/components/ui/tabs.tsx"
)
foreach ($f in $ui) { Add-File $C $f }
$adminPages = Get-FilesByName @("src/app") @("page.tsx") | Where-Object { $_ -match "admin|super" }
$adminPage = $adminPages | Select-Object -First 1
if ($adminPage) { Add-File $C $adminPage }
$routes = Get-FilesByName @("src/app/api") @("route.ts","route.js")
$route = $routes | Select-Object -First 1
if ($route) { Add-File $C $route }
$uiExtras = Get-FilesByName @("src/components/ui","src/lib") @("index.ts","index.tsx","*upload*.ts","*upload*.tsx","*storage*.ts","*rate-limit*.ts","*rateLimit*.ts")
foreach ($f in $uiExtras) { Add-File $C $f }
$uploadRate = Get-FilesByText @("src") @("rateLimit","rate-limit","uploadthing","cloudinary","putObject","maxFileSize","fileTypeFrom") 20
foreach ($f in $uploadRate) { Add-File $C $f }
Save-Bundle "bundle-3-public-portal-ui-api.txt" $C

# 4. Subscription, activation, package metadata
$D = New-Object 'System.Collections.Generic.List[string]'
$D.Add("NEXORA REVIEW - 4 SUBSCRIPTIONS / ACTIVATION / DEPENDENCIES")
$activation = @("package.json","src/lib/services/subscription.ts","src/lib/services/feature-gate.ts","src/lib/services/usage-limits.ts","src/lib/constants/features.ts")
foreach ($f in $activation) { Add-File $D $f }
$subText = Get-FilesByText @("src") @("Subscription","subscription","activateClinic","trialEndsAt","planId","subscriptionStatus") 35
$subNames = Get-FilesByName @("src") @("*subscription*.ts","*subscription*.tsx","*activation*.ts","*activation*.tsx","*plan*.ts","*plan*.tsx","*billing*.ts","*billing*.tsx")
foreach ($f in @($subText) + @($subNames) | Select-Object -Unique) { if ($activation -notcontains $f) { Add-File $D $f } }
Save-Bundle "bundle-4-subscriptions-dependencies.txt" $D

$summary = @"
NEXORA ONBOARDING REVIEW COLLECTION
Project root: $Root
Generated: $(Get-Date -Format s)

Files:
- bundle-1-foundations.txt
- bundle-2-login-provisioning-email.txt
- bundle-3-public-portal-ui-api.txt
- bundle-4-subscriptions-dependencies.txt

No .env files or environment variable values are collected.
Missing candidate paths are marked [MISSING].
The collector also discovers files by filename/content. Check each bundle's FILE headers.
"@
Set-Content -LiteralPath (Join-Path $Out "summary.txt") -Value $summary -Encoding UTF8

Write-Host ""
Write-Host "DONE. Output folder: $Out" -ForegroundColor Cyan
Write-Host "Upload summary.txt and all four bundle files." -ForegroundColor Cyan

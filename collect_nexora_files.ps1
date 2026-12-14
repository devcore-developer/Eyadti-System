# =============================================================================
#  Nexora - Collect files for the AI implementation
# -----------------------------------------------------------------------------
#  Collects the source files required for implementing:
#    TASK 1: Manual Super Admin credential provisioning
#    TASK 2: Public Doctor Onboarding Portal
#  into text bundles you can upload to the AI chat.
#
#  HOW TO RUN (from cmd, any folder):
#     powershell -NoProfile -ExecutionPolicy Bypass -File collect_nexora_files.ps1
#
#  Optional parameters:
#     -Root    "D:\DevCore\Nexora"   (project root - default as shown)
#     -OutDir  "C:\some\folder"      (default: Desktop\nexora_ai_bundles)
#     -Bundles "A,B,C,D"             (which bundles to build)
#
#  The script only READS your project.
#  It NEVER reads .env values - only variable NAMES are written to env-keys.txt.
# =============================================================================

param(
    [string]$Root = "D:\DevCore\Nexora",
    [string]$OutDir = "",
    [string]$Bundles = "A,B,C,D"
)

$ErrorActionPreference = "Stop"
$Root = $Root.TrimEnd('\', '/')

if ([string]::IsNullOrWhiteSpace($OutDir)) {
    $desktop = [Environment]::GetFolderPath('Desktop')
    $OutDir = Join-Path $desktop "nexora_ai_bundles"
}

if (-not (Test-Path -LiteralPath $Root)) {
    Write-Host "ERROR: project root not found: $Root" -ForegroundColor Red
    exit 1
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$utf8Bom = New-Object System.Text.UTF8Encoding $true
$sep = [System.IO.Path]::DirectorySeparatorChar

function Resolve-Collection([string]$Pattern) {
    $pattern = $Pattern.Replace('\', $sep).Replace('/', $sep)
    if ($pattern.Contains('*')) {
        $full = Join-Path $Root $pattern
        $hits = Get-ChildItem -Path $full -File -ErrorAction SilentlyContinue
        return @($hits | Where-Object { $_ } | ForEach-Object { $_.FullName })
    }
    $p = Join-Path $Root $pattern
    if (Test-Path -LiteralPath $p -PathType Leaf) { return @($p) }
    return @()
}

$bundleDefs = [ordered]@{

"A" = @{
    Name = "Core / Prisma / Auth / root configs"
    Files = @(
        "package.json",
        "next.config.*",
        "tailwind.config.*",
        "postcss.config.*",
        "tsconfig.json",
        "components.json",
        "middleware.*",
        "src\middleware.*",
        "prisma\schema.prisma",
        "prisma\schema-task4-changes.prisma",
        "prisma\migrations\migration_lock.toml",
        "prisma\migrations\20261207120000_add_receptionist_permissions\migration.sql",
        "src\lib\prisma.ts",
        "src\lib\db.ts",
        "src\lib\auth.ts",
        "src\lib\password.ts",
        "src\lib\permissions.ts",
        "src\lib\utils.ts",
        "src\lib\design-tokens.ts",
        "src\lib\email.ts",
        "src\lib\i18n-context.tsx",
        "src\actions\auth.ts",
        "src\lib\validations\auth.ts",
        "src\lib\auth\redirect-errors.ts",
        "src\app\api\auth\[...nextauth]\route.ts",
        "src\app\(auth)\login\page.tsx",
        "src\app\api\webhooks\ultramsg\route.ts",
        "src\types\index.ts",
        "src\types\next-auth.d.ts",
        "src\types\subscription.ts"
    )
}

"B" = @{
    Name = "Super Admin provisioning / clinic wizard / invitations / email"
    Files = @(
        "src\lib\actions\clinic-provisioning.ts",
        "src\lib\actions\super-admin.ts",
        "src\lib\actions\saas.ts",
        "src\lib\actions\admin.ts",
        "src\actions\admin.ts",
        "src\lib\actions\subscriptions.ts",
        "src\lib\actions\plans.ts",
        "src\lib\actions\clinic-features.ts",
        "src\lib\validations\saas.ts",
        "src\lib\validations\clinic-provisioning.ts",
        "src\lib\validations\admin.ts",
        "src\lib\features\catalog.ts",
        "src\lib\constants\features.ts",
        "src\lib\notifications\dispatcher.ts",
        "src\lib\notifications\events.ts",
        "src\lib\notifications\types.ts",
        "src\lib\notifications\providers\email-provider.ts",
        "src\app\(dashboard)\super-admin\page.tsx",
        "src\app\(dashboard)\super-admin\clinics\page.tsx",
        "src\app\(dashboard)\super-admin\clinics\clinics-client.tsx",
        "src\app\(dashboard)\super-admin\clinics\new\page.tsx",
        "src\app\(dashboard)\super-admin\clinics\[id]\page.tsx",
        "src\app\(dashboard)\super-admin\clinics\[id]\features\page.tsx",
        "src\app\(dashboard)\super-admin\features\page.tsx",
        "src\app\(dashboard)\super-admin\features\features-client.tsx",
        "src\components\super-admin\clinic-wizard.tsx",
        "src\components\super-admin\dashboard.tsx",
        "src\components\super-admin\clinic-lifecycle-actions.tsx",
        "src\components\super-admin\invitation-status.tsx",
        "src\components\super-admin\clinic-features-client.tsx",
        "src\components\admin\clinic-form.tsx",
        "src\components\admin\clinic-table.tsx",
        "src\components\admin\user-form.tsx",
        "src\components\admin\code-copy-button.tsx"
    )
}

"C" = @{
    Name = "Clinic settings / services / security / audit / nav"
    Files = @(
        "src\lib\actions\settings.ts",
        "src\lib\validations\settings.ts",
        "src\lib\actions\visit-types.ts",
        "src\lib\actions\branches.ts",
        "src\lib\validations\branch.ts",
        "src\lib\actions\clinic-services.ts",
        "src\lib\actions\clinic-branding.ts",
        "src\lib\actions\doctor-capability.ts",
        "src\lib\actions\user-permissions.ts",
        "src\lib\actions\payment-workflow.ts",
        "src\lib\actions\attachments.ts",
        "src\lib\actions\audit.ts",
        "src\lib\utils\attachments.ts",
        "src\app\api\upload\route.ts",
        "src\lib\services\subscription.ts",
        "src\lib\services\trial-system.ts",
        "src\lib\services\feature-gate.ts",
        "src\lib\services\usage-limits.ts",
        "src\lib\services\visit-pricing.ts",
        "src\lib\services\branch-security.ts",
        "src\lib\services\audit.ts",
        "src\lib\features\entitlements.ts",
        "src\lib\features\feature-check.ts",
        "src\lib\features\nav.ts",
        "src\app\(dashboard)\layout.tsx",
        "src\components\dashboard\sidebar-nav.tsx"
    )
}

"D" = @{
    Name = "UI design system + public wizard reference"
    Files = @(
        "src\app\globals.css",
        "src\components\ui\button.tsx",
        "src\components\ui\card.tsx",
        "src\components\ui\input.tsx",
        "src\components\ui\label.tsx",
        "src\components\ui\select.tsx",
        "src\components\ui\textarea.tsx",
        "src\components\ui\switch.tsx",
        "src\components\ui\dialog.tsx",
        "src\components\ui\badge.tsx",
        "src\components\ui\status-badge.tsx",
        "src\components\ui\skeleton.tsx",
        "src\components\ui\separator.tsx",
        "src\components\ui\form-grid.tsx",
        "src\components\ui\form-section.tsx",
        "src\components\ui\page-wrapper.tsx",
        "src\components\ui\page-header.tsx",
        "src\components\ui\section-card.tsx",
        "src\components\ui\kpi-card.tsx",
        "src\components\booking\booking-wizard.tsx",
        "src\components\booking\booking-header.tsx",
        "src\app\book\[slug]\page.tsx",
        "src\app\book\[slug]\layout.tsx"
    )
}
}

try {
    $wanted = $Bundles.Split(',') | ForEach-Object { $_.Trim().ToUpper() } | Where-Object { $_ -ne '' }
    foreach ($w in $wanted) {
        if (-not $bundleDefs.Contains($w)) {
            Write-Host "WARNING: unknown bundle '$w' (valid: A,B,C,D) - skipped" -ForegroundColor Yellow
        }
    }

    $allMissing = @()
    $summaryLines = New-Object System.Collections.Generic.List[string]
    $summaryLines.Add("NEXORA - AI IMPLEMENTATION BUNDLE SUMMARY")
    $summaryLines.Add("Generated : $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')")
    $summaryLines.Add("Root      : $Root")
    $summaryLines.Add("")
    $summaryLines.Add("NEXT STEP: upload bundle-A.txt, bundle-B.txt, bundle-C.txt,")
    $summaryLines.Add("bundle-D.txt and env-keys.txt to the AI chat.")
    $summaryLines.Add("")

    foreach ($key in $bundleDefs.Keys) {
        if ($wanted -notcontains $key) { continue }
        $def = $bundleDefs[$key]

        $sb = New-Object System.Text.StringBuilder
        [void]$sb.AppendLine("=== NEXORA AI BUNDLE $key - $($def.Name) ===")
        [void]$sb.AppendLine("Root      : $Root")
        [void]$sb.AppendLine("Generated : $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')")
        [void]$sb.AppendLine()

        $found = 0
        $bundleMissing = New-Object System.Collections.Generic.List[string]

        foreach ($pat in $def.Files) {
            $paths = Resolve-Collection $pat
            if ($paths.Count -eq 0) {
                $bundleMissing.Add($pat)
                [void]$sb.AppendLine("!!!!! MISSING (not found on disk): $pat")
                [void]$sb.AppendLine()
                continue
            }
            foreach ($p in $paths) {
                $rel = $p.Substring($Root.Length).TrimStart('\', '/')
                try {
                    $txt = [System.IO.File]::ReadAllText($p)
                } catch {
                    $bundleMissing.Add("$pat (read error: $($_.Exception.Message))")
                    continue
                }
                $lineCount = ($txt -split "`n").Count
                [void]$sb.AppendLine("==================== FILE: $rel  ($lineCount lines) ====================")
                [void]$sb.AppendLine($txt)
                [void]$sb.AppendLine("==================== END FILE: $rel ====================")
                [void]$sb.AppendLine()
                $found++
            }
        }

        $outFile = Join-Path $OutDir ("bundle-$key.txt")
        [System.IO.File]::WriteAllText($outFile, $sb.ToString(), $utf8Bom)
        $sizeKB = [math]::Round((Get-Item -LiteralPath $outFile).Length / 1KB, 1)

        Write-Host "Bundle $key : $found files collected, $($bundleMissing.Count) missing, $sizeKB KB"
        Write-Host "   -> $outFile"
        if ($sizeKB -gt 900) {
            Write-Host "   NOTE: this bundle is large - upload it alone in a separate message." -ForegroundColor Yellow
        }
        foreach ($m in $bundleMissing) {
            Write-Host "   MISSING: $m" -ForegroundColor Yellow
        }
        if ($found -eq 0) {
            Write-Host "   WARNING: no files found for this bundle - check the -Root path!" -ForegroundColor Red
        }

        $summaryLines.Add("Bundle $key ($($def.Name))")
        $summaryLines.Add("  found: $found   missing: $($bundleMissing.Count)   size: $sizeKB KB   -> bundle-$key.txt")
        foreach ($m in $bundleMissing) { $summaryLines.Add("  MISSING: $m") }
        $summaryLines.Add("")
        $allMissing += $bundleMissing
    }

    # ---- .env variable NAMES only (values are never read) ----
    $envNames = New-Object System.Collections.Generic.List[string]
    foreach ($candidate in @(".env", ".env.local")) {
        $envPath = Join-Path $Root $candidate
        if (Test-Path -LiteralPath $envPath -PathType Leaf) {
            foreach ($line in [System.IO.File]::ReadAllLines($envPath)) {
                $t = $line.Trim()
                if ($t.Length -eq 0 -or $t.StartsWith('#')) { continue }
                if ($t.Contains('=')) {
                    $name = $t.Split('=')[0].Trim()
                    if ($name -ne '' -and -not $envNames.Contains($name)) { $envNames.Add($name) }
                }
            }
        }
    }
    if ($envNames.Count -gt 0) {
        $esb = New-Object System.Text.StringBuilder
        [void]$esb.AppendLine("=== NEXORA .env VARIABLE NAMES ONLY (values NOT included) ===")
        foreach ($n in $envNames) { [void]$esb.AppendLine($n) }
        $envFile = Join-Path $OutDir "env-keys.txt"
        [System.IO.File]::WriteAllText($envFile, $esb.ToString(), $utf8Bom)
        Write-Host "Env keys : $($envNames.Count) variable names (no values) -> $envFile"
    } else {
        Write-Host "Env keys : no .env / .env.local found - skipped"
    }

    $summaryFile = Join-Path $OutDir "summary.txt"
    [System.IO.File]::WriteAllText($summaryFile, ($summaryLines -join "`r`n") + "`r`n", $utf8Bom)

    Write-Host ""
    Write-Host "==============================================================" -ForegroundColor Green
    Write-Host " DONE. Output folder: $OutDir" -ForegroundColor Green
    Write-Host " Upload these files to the AI chat:" -ForegroundColor Green
    Get-ChildItem -LiteralPath $OutDir -File | ForEach-Object {
        Write-Host ("   - {0}  ({1} KB)" -f $_.Name, [math]::Round($_.Length / 1KB, 1))
    }
    if ($allMissing.Count -gt 0) {
        Write-Host " Some files were missing (yellow above) - that is OK, just upload what was collected." -ForegroundColor Yellow
    }
    Write-Host "==============================================================" -ForegroundColor Green
} catch {
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host $_.ScriptStackTrace -ForegroundColor DarkGray
    exit 1
}

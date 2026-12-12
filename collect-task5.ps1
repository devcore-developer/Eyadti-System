# Nexora Task 5 input collector

$ErrorActionPreference = "Continue"

$root = (Get-Location).Path
$outFile = Join-Path $root "task5-inputs.txt"

$files = @(
    "src/lib/permissions/user-permissions.ts",
    "src/lib/permissions/patients.ts",
    "src/actions/unified-appointment.ts",
    "src/actions/appointments.ts",
    "src/actions/patients.ts",
    "src/app/(dashboard)/waiting-room/page.tsx",
    "src/components/waiting-room/queue-card.tsx",
    "src/components/waiting-room/waiting-room-client.tsx",
    "src/components/appointments/check-in-button.tsx",
    "src/components/appointments/appointment-form.tsx",
    "src/app/(dashboard)/patients/[id]/page.tsx",
    "src/lib/actions/booking.ts",
    "src/lib/actions/patients.ts",
    "src/lib/services/visit-pricing.ts",
    "src/lib/patients/patient-age.ts"
)

$header = "Nexora Task 5 inputs - collected " + (Get-Date -Format "yyyy-MM-dd HH:mm")

Set-Content -LiteralPath $outFile -Value $header -Encoding UTF8

foreach ($f in $files) {
    $path = Join-Path $root $f

    if (Test-Path -LiteralPath $path -PathType Leaf) {
        $content = [System.IO.File]::ReadAllText($path)

        Add-Content -LiteralPath $outFile -Value ("`r`nFILE: " + $f) -Encoding UTF8
        Add-Content -LiteralPath $outFile -Value $content -Encoding UTF8
        Add-Content -LiteralPath $outFile -Value "" -Encoding UTF8

        Write-Host ("OK      " + $f) -ForegroundColor Green
    }
    else {
        Add-Content -LiteralPath $outFile -Value ("FILE: " + $f + " [MISSING]") -Encoding UTF8

        Write-Host ("MISSING " + $f) -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host ("Done -> " + $outFile) -ForegroundColor Green

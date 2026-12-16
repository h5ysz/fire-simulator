# Apply reviewed incident media v4 as active (backs up current active first).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root 'public/media/incident-scenes-review-v4'
$dst = Join-Path $root 'public/media/incident-scenes'
$backup = Join-Path $root ("public/media/incident-scenes-backup-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
if (!(Test-Path $src)) { throw "Review folder not found: $src" }
Copy-Item $dst $backup -Recurse
Get-ChildItem $src -Filter *.mp4 | ForEach-Object { Copy-Item $_.FullName (Join-Path $dst $_.Name) -Force }
Write-Host "Backed up active to $backup"
Write-Host "Applied v4 review clips to $dst"

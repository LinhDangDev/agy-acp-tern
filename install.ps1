# agy-omp installer for Windows
#
# Usage:
#   irm https://raw.githubusercontent.com/LinhDangDev/agy-acp-tern/main/install.ps1 | iex
#
# Or with options:
#   & ([scriptblock]::Create((irm https://raw.githubusercontent.com/LinhDangDev/agy-acp-tern/main/install.ps1))) -Version 1.0.0
#
# Installs agy-omp.exe and agy-acp-omp.exe (the same binary, dispatched by name)
# into %LOCALAPPDATA%\Programs\agy-omp and adds that folder to the user PATH.
# Set NO_COLOR or AGY_OMP_PLAIN=1 to disable the decorated terminal UI.

param(
    [string]$Version = "",
    [string]$BinDir = "",
    [switch]$NoPath
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

if ($PSVersionTable.PSVersion -lt [version]"5.1") {
    throw "Windows PowerShell 5.1 or newer is required (found $($PSVersionTable.PSVersion))."
}
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$Repo = if ($env:AGY_OMP_REPO) { $env:AGY_OMP_REPO } else { "LinhDangDev/agy-acp-tern" }
if (-not $Version) {
    $Version = if ($env:AGY_OMP_VERSION) { $env:AGY_OMP_VERSION } else { "latest" }
}
if (-not $BinDir) {
    $BinDir = if ($env:AGY_OMP_BIN_DIR) { $env:AGY_OMP_BIN_DIR } else { Join-Path $env:LOCALAPPDATA "Programs\agy-omp" }
}

# Decorative installer UI: enabled only on an interactive console with color
# (or when AGY_OMP_FORCE_UI=1 is set explicitly for demos/tests).
$Ui = $true
if ($env:NO_COLOR -or $env:AGY_OMP_PLAIN) { $Ui = $false }
else {
    try {
        if ([Console]::IsOutputRedirected -and -not $env:AGY_OMP_FORCE_UI) { $Ui = $false }
    } catch {
        # Older hosts may not expose IsOutputRedirected; keep UI enabled.
    }
}

function Write-Banner {
    param([string]$ReleaseLabel, [string]$Asset, [string]$InstallDir)
    if (-not $Ui) { return }
    Write-Host ""
    Write-Host "  +----------------------------------------------------------+" -ForegroundColor Cyan
    Write-Host "  |  agy-omp installer                                       |" -ForegroundColor Cyan
    Write-Host "  |  OMP-style Antigravity UI + transparent ACP proxy        |" -ForegroundColor DarkGray
    Write-Host "  +----------------------------------------------------------+" -ForegroundColor Cyan
    Write-Host ("    release: {0}   target: {1}" -f $ReleaseLabel, $Asset) -ForegroundColor DarkGray
    Write-Host ("    bin dir: {0}" -f $InstallDir) -ForegroundColor DarkGray
}

function Write-Step {
    param([int]$Step, [string]$Text)
    if ($Ui) {
        Write-Host ""
        Write-Host ("  [{0}/4] {1}" -f $Step, $Text) -ForegroundColor Cyan
    }
}

function Write-Ok {
    param([string]$Text)
    if ($Ui) { Write-Host ("    OK  {0}" -f $Text) -ForegroundColor Green }
    else { Write-Host $Text }
}

function Write-Info {
    param([string]$Text)
    if ($Ui) { Write-Host ("    {0}" -f $Text) -ForegroundColor DarkGray }
}

function Write-DownloadProgress {
    param([string]$Label, [long]$Done, [long]$Total)
    if (-not $Ui) { return }
    $width = 28
    $pct = 0
    if ($Total -gt 0) {
        $pct = [int](($Done * 100) / $Total)
        if ($pct -gt 100) { $pct = 100 }
    }
    $filled = [int](($pct * $width) / 100)
    $bar = (("#" * $filled) + ("-" * ($width - $filled)))
    $doneMb = [Math]::Round($Done / 1MB, 1)
    $sizeText = "{0} MB" -f $doneMb
    if ($Total -gt 0) { $sizeText = "{0} / {1} MB" -f $doneMb, ([Math]::Round($Total / 1MB, 1)) }
    Write-Host -NoNewline ("`r    {0} [{1}] {2,3}%  {3}  " -f $Label, $bar, $pct, $sizeText) -ForegroundColor Cyan
}

function Get-RemoteFile {
    param([string]$Uri, [string]$OutFile, [string]$Label, [switch]$ShowProgress)
    $request = [System.Net.HttpWebRequest]::Create($Uri)
    $request.UserAgent = "agy-omp-installer"
    $request.Timeout = 60000
    $response = $null
    $inStream = $null
    $outStream = $null
    try {
        $response = $request.GetResponse()
        $total = $response.ContentLength
        $inStream = $response.GetResponseStream()
        $outStream = [System.IO.File]::Create($OutFile)
        $buffer = New-Object byte[] 65536
        $done = [long]0
        $lastDraw = [DateTime]::UtcNow
        while (($read = $inStream.Read($buffer, 0, $buffer.Length)) -gt 0) {
            $outStream.Write($buffer, 0, $read)
            $done += $read
            if ($ShowProgress -and $Ui) {
                $now = [DateTime]::UtcNow
                if (($now - $lastDraw).TotalMilliseconds -ge 120) {
                    Write-DownloadProgress -Label $Label -Done $done -Total $total
                    $lastDraw = $now
                }
            }
        }
        if ($ShowProgress -and $Ui) {
            Write-DownloadProgress -Label $Label -Done $done -Total $total
            Write-Host ""
        }
    } finally {
        if ($outStream) { $outStream.Dispose() }
        if ($inStream) { $inStream.Dispose() }
        if ($response) { $response.Close() }
    }
}

$Normalized = $Version.Trim()
if ($Normalized -eq "latest") {
    $BaseUrl = "https://github.com/$Repo/releases/latest/download"
    $ReleaseLabel = "latest"
} else {
    if ($Normalized.StartsWith("v") -or $Normalized.StartsWith("V")) {
        $Normalized = $Normalized.Substring(1)
    }
    if ($Normalized -notmatch '^[0-9]') {
        throw "Invalid version: $Version"
    }
    $BaseUrl = "https://github.com/$Repo/releases/download/v$Normalized"
    $ReleaseLabel = "v$Normalized"
}

# One prebuilt Windows x64 binary covers x64 Windows and ARM64 Windows (emulated).
$Asset = "agy-omp-windows-x64.exe"
$Tmp = Join-Path ([IO.Path]::GetTempPath()) ("agy-omp-install-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $Tmp | Out-Null

try {
    Write-Banner -ReleaseLabel $ReleaseLabel -Asset $Asset -InstallDir $BinDir

    $AssetPath = Join-Path $Tmp $Asset
    $SumsPath = Join-Path $Tmp "SHA256SUMS"

    Write-Step -Step 1 -Text "Resolving release"
    Write-Info ("{0} - {1}" -f $Repo, $Asset)
    Write-Info ("Install directory: {0}" -f $BinDir)

    if ($Ui) { Write-Step -Step 2 -Text ("Downloading {0} ({1})" -f $Asset, $ReleaseLabel) }
    else { Write-Host "Downloading $Asset ($ReleaseLabel)..." }
    Get-RemoteFile -Uri "$BaseUrl/$Asset" -OutFile $AssetPath -Label "agy-omp" -ShowProgress
    Get-RemoteFile -Uri "$BaseUrl/SHA256SUMS" -OutFile $SumsPath -Label "SHA256SUMS"

    if ($Ui) { Write-Step -Step 3 -Text "Verifying SHA-256 checksum" }
    $Line = Get-Content -Path $SumsPath |
        Where-Object { $_ -match "\s\*?$([regex]::Escape($Asset))\s*$" } |
        Select-Object -First 1
    if (-not $Line) {
        throw "SHA256SUMS has no entry for $Asset"
    }
    $Expected = (($Line -split '\s+')[0]).ToLowerInvariant()
    # Use .NET directly instead of Get-FileHash, which may not auto-load when
    # PowerShell is launched with a minimal PSModulePath (e.g. from Git Bash).
    $Sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $Stream = [System.IO.File]::OpenRead($AssetPath)
        try {
            $HashBytes = $Sha.ComputeHash($Stream)
        } finally {
            $Stream.Dispose()
        }
    } finally {
        $Sha.Dispose()
    }
    $Actual = (($HashBytes | ForEach-Object { $_.ToString("x2") }) -join "")
    if ($Expected -ne $Actual) {
        throw "Checksum mismatch for ${Asset}: expected $Expected, got $Actual"
    }
    if ($Ui) { Write-Ok ("Checksum verified ({0}...)" -f $Expected.Substring(0, 12)) }
    else { Write-Host "Checksum verified." }

    if ($Ui) { Write-Step -Step 4 -Text "Installing binaries" }
    New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
    $Target = Join-Path $BinDir "agy-omp.exe"
    $Proxy = Join-Path $BinDir "agy-acp-omp.exe"
    Copy-Item -Force -Path $AssetPath -Destination $Target
    Copy-Item -Force -Path $AssetPath -Destination $Proxy

    if ($Ui) {
        Write-Ok ("agy-omp.exe     -> {0}" -f $Target)
        Write-Ok ("agy-acp-omp.exe -> {0}" -f $Proxy)
        $VersionOut = (& $Target --version 2>&1 | Select-Object -First 1)
        Write-Host ""
        Write-Host "  +-- Installed -----------------------------------------------+" -ForegroundColor Green
        Write-Host ("    {0}" -f $VersionOut) -ForegroundColor Green
        Write-Host ("    {0,-18}  {1}" -f "Standalone OMP UI", "agy-omp") -ForegroundColor DarkGray
        Write-Host ("    {0,-18}  {1}" -f "ACP proxy for Tern", "agy-acp-omp") -ForegroundColor DarkGray
        Write-Host "  +----------------------------------------------------------+" -ForegroundColor Green
    }

    if (-not $NoPath) {
        $Trimmed = $BinDir.TrimEnd('\')
        $UserPath = [Environment]::GetEnvironmentVariable("Path", "User")
        $Parts = @($UserPath -split ';' | Where-Object { $_ -and $_.TrimEnd('\').ToLowerInvariant() -ne $Trimmed.ToLowerInvariant() })
        $HasUserPath = ($UserPath -split ';') | Where-Object { $_ -and $_.TrimEnd('\').ToLowerInvariant() -eq $Trimmed.ToLowerInvariant() }
        if (-not $HasUserPath) {
            [Environment]::SetEnvironmentVariable("Path", (($Parts + $BinDir) -join ';'), "User")
            if ($Ui) { Write-Host ("    !   Added {0} to your user PATH (open a new terminal to pick it up)." -f $BinDir) -ForegroundColor Yellow }
            else { Write-Host "Added $BinDir to your user PATH (open a new terminal to pick it up)." }
        }
        $SessionHas = ($env:Path -split ';') | Where-Object { $_ -and $_.TrimEnd('\').ToLowerInvariant() -eq $Trimmed.ToLowerInvariant() }
        if (-not $SessionHas) {
            $env:Path = "$BinDir;$env:Path"
        }
    }

    if (-not $Ui) {
        Write-Host "Installed agy-omp ($ReleaseLabel) to $BinDir"
        & $Target --version
    } else {
        Write-Host ""
    }
} finally {
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $Tmp
}

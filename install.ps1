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
    $AssetPath = Join-Path $Tmp $Asset
    $SumsPath = Join-Path $Tmp "SHA256SUMS"

    Write-Host "Downloading $Asset ($ReleaseLabel)..."
    Invoke-WebRequest -UseBasicParsing -Uri "$BaseUrl/$Asset" -OutFile $AssetPath
    Invoke-WebRequest -UseBasicParsing -Uri "$BaseUrl/SHA256SUMS" -OutFile $SumsPath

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
    Write-Host "Checksum verified."

    New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
    $Target = Join-Path $BinDir "agy-omp.exe"
    $Proxy = Join-Path $BinDir "agy-acp-omp.exe"
    Copy-Item -Force -Path $AssetPath -Destination $Target
    Copy-Item -Force -Path $AssetPath -Destination $Proxy

    if (-not $NoPath) {
        $Trimmed = $BinDir.TrimEnd('\')
        $UserPath = [Environment]::GetEnvironmentVariable("Path", "User")
        $Parts = @($UserPath -split ';' | Where-Object { $_ -and $_.TrimEnd('\').ToLowerInvariant() -ne $Trimmed.ToLowerInvariant() })
        $HasUserPath = ($UserPath -split ';') | Where-Object { $_ -and $_.TrimEnd('\').ToLowerInvariant() -eq $Trimmed.ToLowerInvariant() }
        if (-not $HasUserPath) {
            [Environment]::SetEnvironmentVariable("Path", (($Parts + $BinDir) -join ';'), "User")
            Write-Host "Added $BinDir to your user PATH (open a new terminal to pick it up)."
        }
        $SessionHas = ($env:Path -split ';') | Where-Object { $_ -and $_.TrimEnd('\').ToLowerInvariant() -eq $Trimmed.ToLowerInvariant() }
        if (-not $SessionHas) {
            $env:Path = "$BinDir;$env:Path"
        }
    }

    Write-Host "Installed agy-omp ($ReleaseLabel) to $BinDir"
    & $Target --version
} finally {
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $Tmp
}

[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateSet("up", "down", "restart", "update", "logs", "status", "help")]
    [string]$Command = "up",
    [switch]$DryRun
)

# WordFloat server one-click deployment (Docker Compose) for Windows PowerShell.
# Usage:
#   powershell -ExecutionPolicy Bypass -File server\deploy.ps1
#   powershell -ExecutionPolicy Bypass -File server\deploy.ps1 status
#   powershell -ExecutionPolicy Bypass -File server\deploy.ps1 logs
#
# First run needs an AI key. Provide it interactively or set AI_API_KEY before running.

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ComposeFile = Join-Path $ScriptDir "docker-compose.yml"
$EnvFile = if ($env:WORDFLOAT_ENV_FILE) { $env:WORDFLOAT_ENV_FILE } else { Join-Path $ScriptDir ".env" }
$EnvExample = Join-Path $ScriptDir ".env.example"
$HealthUrl = if ($env:WORDFLOAT_HEALTH_URL) { $env:WORDFLOAT_HEALTH_URL } else { "http://127.0.0.1:3000/api/health" }
$script:ComposeCommand = @()
$script:EnvBackedUp = $false

function Write-Step([string]$Message) {
    Write-Host "[wordfloat] $Message" -ForegroundColor Cyan
}

function Write-Warn([string]$Message) {
    Write-Host "[wordfloat] $Message" -ForegroundColor Yellow
}

function Fail([string]$Message) {
    Write-Host "[wordfloat] ERROR: $Message" -ForegroundColor Red
    exit 1
}

function Show-Usage {
    @"
WordFloat server one-click deployment

Usage:
  powershell -ExecutionPolicy Bypass -File server\deploy.ps1 [up|down|restart|update|logs|status|help] [-DryRun]

Environment overrides:
  AI_BASE_URL   Override AI_BASE_URL in server\.env
  AI_API_KEY    Override AI_API_KEY in server\.env
  AI_MODEL      Override AI_MODEL in server\.env
  WORDFLOAT_ENV_FILE  Use a different .env path (for tests/CI)

Examples:
  `$env:AI_API_KEY="sk-xxx"; `$env:AI_MODEL="gpt-4o-mini"; .\server\deploy.ps1
  .\server\deploy.ps1 status
  .\server\deploy.ps1 logs
"@ | Write-Host
}

function New-Secret {
    $bytes = New-Object byte[] 48
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    }
    finally {
        $rng.Dispose()
    }
    return [Convert]::ToBase64String($bytes).Replace("+", "-").Replace("/", "_").TrimEnd("=")
}

function Read-EnvLines {
    if (!(Test-Path -LiteralPath $EnvFile)) {
        return @()
    }
    return [System.IO.File]::ReadAllLines($EnvFile, [System.Text.Encoding]::UTF8)
}

function Read-EnvValue([string]$Key) {
    $prefix = "$Key="
    $value = $null
    foreach ($line in (Read-EnvLines)) {
        if ($line.StartsWith($prefix)) {
            $value = $line.Substring($prefix.Length).Trim()
        }
    }
    return $value
}

function Set-EnvValue([string]$Key, [string]$Value) {
    $prefix = "$Key="
    $lines = @(Read-EnvLines)
    $updated = New-Object System.Collections.Generic.List[string]
    $found = $false

    # 修改前自动备份，绝不静默覆盖用户的 .env
    if (!$script:EnvBackedUp -and (Test-Path -LiteralPath $EnvFile)) {
        $backup = "$EnvFile.bak." + (Get-Date -Format "yyyyMMdd-HHmmss")
        Copy-Item -LiteralPath $EnvFile -Destination $backup -Force
        $script:EnvBackedUp = $true
        Write-Step "Backed up existing .env to $(Split-Path -Leaf $backup)"
    }

    foreach ($line in $lines) {
        if ($line.StartsWith($prefix)) {
            $updated.Add("$Key=$Value")
            $found = $true
        }
        else {
            $updated.Add($line)
        }
    }
    if (!$found) {
        $updated.Add("$Key=$Value")
    }

    $encoding = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllLines($EnvFile, $updated.ToArray(), $encoding)
}

function Initialize-EnvFile([switch]$RequireAiKey) {
    if (!(Test-Path -LiteralPath $EnvFile)) {
        Copy-Item -LiteralPath $EnvExample -Destination $EnvFile
        Write-Step "Created server\.env from .env.example"
    }

    foreach ($name in @("AI_BASE_URL", "AI_MODEL", "AI_API_KEY")) {
        $value = [Environment]::GetEnvironmentVariable($name)
        if (![string]::IsNullOrWhiteSpace($value)) {
            Set-EnvValue $name $value
            Write-Step "Applied environment variable $name"
        }
    }

    $secret = Read-EnvValue "JWT_SECRET"
    if ([string]::IsNullOrWhiteSpace($secret) -or $secret -eq "change-me-to-a-long-random-secret" -or $secret.Length -lt 16) {
        Set-EnvValue "JWT_SECRET" (New-Secret)
        Write-Step "Generated JWT_SECRET"
    }

    if ($RequireAiKey) {
        $key = Read-EnvValue "AI_API_KEY"
        if ([string]::IsNullOrWhiteSpace($key) -or $key -eq "sk-your-key") {
            if ([Console]::IsInputRedirected) {
                Fail "AI_API_KEY is still a placeholder. Set the AI_API_KEY environment variable or edit server\.env."
            }
            $secure = Read-Host "Enter AI_API_KEY (input hidden)" -AsSecureString
            $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
            try {
                $plain = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
            }
            finally {
                [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
            }
            if ([string]::IsNullOrWhiteSpace($plain)) {
                Fail "AI_API_KEY cannot be empty."
            }
            Set-EnvValue "AI_API_KEY" $plain
            Write-Step "Saved AI_API_KEY to server\.env"
        }

        $model = Read-EnvValue "AI_MODEL"
        if ([string]::IsNullOrWhiteSpace($model)) {
            Fail "AI_MODEL is missing in server\.env."
        }
        Write-Step ("AI endpoint ready: {0} / {1}" -f (Read-EnvValue "AI_BASE_URL"), $model)
    }
}

function Initialize-Docker {
    if (!(Get-Command docker -ErrorAction SilentlyContinue)) {
        Fail "docker not found. Install Docker Desktop or Docker Engine first."
    }

    docker compose version *> $null
    if ($LASTEXITCODE -eq 0) {
        $script:ComposeCommand = @("docker", "compose")
    }
    elseif (Get-Command docker-compose -ErrorAction SilentlyContinue) {
        $script:ComposeCommand = @("docker-compose")
    }
    else {
        Fail "Docker Compose not found (docker compose or docker-compose)."
    }

    if (!$DryRun) {
        docker info *> $null
        if ($LASTEXITCODE -ne 0) {
            Fail "Docker daemon is not running. Start Docker Desktop and retry."
        }
    }
}

function Invoke-Compose([string[]]$ComposeArgs) {
    $exe = $script:ComposeCommand[0]
    $prefix = @()
    if ($script:ComposeCommand.Count -gt 1) {
        $prefix = $script:ComposeCommand[1..($script:ComposeCommand.Count - 1)]
    }
    # 让容器的 env_file 与脚本使用的是同一个文件，测试时可完全指向临时文件
    $env:WORDFLOAT_COMPOSE_ENV_FILE = $EnvFile
    & $exe @prefix -f $ComposeFile @ComposeArgs
    if ($LASTEXITCODE -ne 0) {
        Fail ("docker compose failed with exit code {0}" -f $LASTEXITCODE)
    }
}

function Wait-Health([int]$Attempts = 30) {
    for ($i = 1; $i -le $Attempts; $i++) {
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $HealthUrl -TimeoutSec 3
            if ($response.StatusCode -eq 200) {
                return $true
            }
        }
        catch {
            # Service may still be starting.
        }
        if ($i -lt $Attempts) {
            Start-Sleep -Seconds 2
        }
    }
    return $false
}

switch ($Command) {
    "help" {
        Show-Usage
        return
    }

    "up" {
        Initialize-Docker
        Initialize-EnvFile -RequireAiKey
        if ($DryRun) {
            Write-Step "Dry run: docker compose -f $ComposeFile up -d --build"
            return
        }
        Write-Step "Building and starting containers (first build may take a few minutes)..."
        Invoke-Compose @("up", "-d", "--build")
        if (Wait-Health 30) {
            Write-Step "Service is healthy: $HealthUrl"
        }
        else {
            Write-Warn "Health check did not pass. Run: .\server\deploy.ps1 logs"
        }
        Invoke-Compose @("ps")
        return
    }

    "update" {
        Initialize-Docker
        Initialize-EnvFile -RequireAiKey
        if ($DryRun) {
            Write-Step "Dry run: docker compose -f $ComposeFile up -d --build --force-recreate"
            return
        }
        Write-Step "Rebuilding and recreating containers..."
        Invoke-Compose @("up", "-d", "--build", "--force-recreate")
        if (Wait-Health 30) {
            Write-Step "Update finished: $HealthUrl"
        }
        else {
            Write-Warn "Health check did not pass after update. Run: .\server\deploy.ps1 logs"
        }
        Invoke-Compose @("ps")
        return
    }

    "down" {
        Initialize-Docker
        Initialize-EnvFile
        Write-Step "Stopping and removing containers (volume wordfloat-data is kept)..."
        Invoke-Compose @("down")
        return
    }

    "restart" {
        Initialize-Docker
        Initialize-EnvFile
        Invoke-Compose @("restart")
        if (Wait-Health 30) {
            Write-Step "Restart finished: $HealthUrl"
        }
        else {
            Write-Warn "Health check did not pass after restart. Run: .\server\deploy.ps1 logs"
        }
        return
    }

    "logs" {
        Initialize-Docker
        Initialize-EnvFile
        Invoke-Compose @("logs", "-f", "--tail=200")
        return
    }

    "status" {
        Initialize-Docker
        Initialize-EnvFile
        Invoke-Compose @("ps")
        if (Wait-Health 1) {
            Write-Step "Health check passed: $HealthUrl"
        }
        else {
            Write-Warn "Health check failed: $HealthUrl"
        }
        return
    }

    default {
        Show-Usage
        return
    }
}
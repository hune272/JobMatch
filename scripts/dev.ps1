# Starts everything for development: Docker (MongoDB, Redis, Mailpit, Ollama with its models),
# then api, worker and web in watch mode.
#   .\scripts\dev.ps1            # with Ollama (needed for the CV parser and the explanations)
#   .\scripts\dev.ps1 -NoOllama  # without (AI_PROVIDER=mock in .env, or an Ollama elsewhere)
param([switch]$NoOllama, [switch]$Ollama)
. "$PSScriptRoot\_env.ps1"
# No ErrorActionPreference=Stop: docker writes progress to stderr, which PowerShell 5.1 would
# treat as an error. Exit codes are checked instead.

function Stop-WithMessage([string]$msg) {
  Write-Host ""
  Write-Host $msg -ForegroundColor Red
  exit 1
}

function Get-EnvValue([string]$name, [string]$default) {
  $line = Get-Content .env | Where-Object { $_ -match "^\s*$name\s*=" } | Select-Object -First 1
  if (-not $line) { return $default }
  $value = ($line -split '=', 2)[1].Trim()
  if ($value) { return $value } else { return $default }
}

# --- Checks -----------------------------------------------------------------------------------
if (-not (Test-Path .env)) { Stop-WithMessage "Lipsește .env. Rulează întâi .\scripts\setup.ps1" }
if (-not (Test-Path node_modules)) { Stop-WithMessage "Lipsesc dependențele. Rulează întâi .\scripts\setup.ps1" }
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Stop-WithMessage "Docker nu e instalat. Instalează Docker Desktop: https://www.docker.com/products/docker-desktop/"
}
docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  Stop-WithMessage "Docker nu rulează. Pornește Docker Desktop, așteaptă să scrie 'Engine running', apoi rulează din nou."
}
if ((Get-EnvValue 'ADMIN_EMAIL' '') -eq 'you@example.com') {
  Write-Host "Atenție: ADMIN_EMAIL din .env e încă you@example.com (contul de login)." -ForegroundColor Yellow
}

$useOllama = -not $NoOllama -and (Get-EnvValue 'AI_PROVIDER' 'ollama') -ne 'mock'
$compose = @('compose', '-f', 'infra/docker/docker-compose.yml')

# NVIDIA GPU for Ollama: only with a driver that this Ollama version supports (550 or newer).
if ($useOllama -and (Get-Command nvidia-smi -ErrorAction SilentlyContinue)) {
  $gpu = (& nvidia-smi --query-gpu=name,driver_version --format=csv,noheader 2>$null | Select-Object -First 1)
  if ($gpu) {
    $name, $driver = $gpu -split ',\s*'
    if ([int]($driver -split '\.')[0] -ge 550) {
      $compose += @('-f', 'infra/docker/docker-compose.gpu.yml')
      Write-Host "GPU: $name (driver $driver) - Ollama rulează pe GPU." -ForegroundColor Green
    } else {
      Write-Host "GPU: $name, dar driverul $driver e prea vechi pentru Ollama (trebuie 550+)." -ForegroundColor Yellow
      Write-Host "     Actualizează driverul NVIDIA ca analiza să fie de câteva ori mai rapidă; acum merge pe CPU." -ForegroundColor Yellow
    }
  }
}
$compose += @('--env-file', '.env')
if ($useOllama) { $compose += @('--profile', 'ollama') }

# --- Containers -------------------------------------------------------------------------------
Write-Host "Pornesc containerele (MongoDB, Redis, Mailpit$(if ($useOllama) { ', Ollama' }))..."
docker @compose up -d --wait
if ($LASTEXITCODE -ne 0) {
  # Usually a stopped container still pointing at a removed network: recreate once.
  Write-Host 'Reîncerc cu containere recreate...' -ForegroundColor Yellow
  docker @compose up -d --wait --force-recreate
}
if ($LASTEXITCODE -ne 0) { Stop-WithMessage "Containerele nu au pornit. Vezi: docker compose -f infra/docker/docker-compose.yml logs" }

# --- Ollama models ----------------------------------------------------------------------------
if ($useOllama) {
  $models = @((Get-EnvValue 'OLLAMA_LLM_MODEL' 'qwen2.5:7b'), (Get-EnvValue 'OLLAMA_EMBED_MODEL' 'bge-m3'))
  $installed = docker exec jobmatch-ollama-1 ollama list 2>$null
  foreach ($m in $models) {
    $short = $m -replace ':latest$', ''
    if (-not ($installed | Select-String -SimpleMatch "$short")) {
      Write-Host "Descarc modelul $m (o singură dată, câțiva GB)..."
      docker exec jobmatch-ollama-1 ollama pull $m
      if ($LASTEXITCODE -ne 0) { Stop-WithMessage "Nu am putut descărca $m. Verifică internetul și spațiul pe disc." }
    }
  }
  Write-Host "Ollama: modelele $($models -join ', ') sunt prezente." -ForegroundColor Green
}

# Alerts go to Mailpit unless .env sets another SMTP server.
if (-not (Get-EnvValue 'SMTP_HOST' '')) { $env:SMTP_HOST = '127.0.0.1'; $env:SMTP_PORT = '1025' }

Write-Host ""
Write-Host "Web:      http://localhost:5173" -ForegroundColor Cyan
Write-Host "API:      http://localhost:3000/api/docs" -ForegroundColor Cyan
Write-Host "E-mailuri: http://localhost:8025 (Mailpit)" -ForegroundColor Cyan
Write-Host ""
pnpm dev

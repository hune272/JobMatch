param([switch]$Ollama)
. "$PSScriptRoot\_env.ps1"
$args2 = @('compose','-f','infra/docker/docker-compose.yml','--env-file','.env')
if ($Ollama) { $args2 += @('--profile','ollama') }
docker @args2 up -d
pnpm dev

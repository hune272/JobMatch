. "$PSScriptRoot\_env.ps1"
$ans = Read-Host "This deletes .data\mongo, redis, ollama (models!). Type YES"
if ($ans -ne 'YES') { exit }
docker compose -f infra/docker/docker-compose.yml --profile ollama down
foreach ($d in 'mongo','redis','ollama') { Remove-Item -Recurse -Force "$Root\.data\$d" -ErrorAction SilentlyContinue; New-Item -ItemType Directory "$Root\.data\$d" | Out-Null }

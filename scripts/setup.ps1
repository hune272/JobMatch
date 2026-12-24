. "$PSScriptRoot\_env.ps1"
if (-not (Test-Path "$Root\.data\bin\pnpm.cmd")) { corepack enable --install-directory "$Root\.data\bin" pnpm }
if (-not (Test-Path .env)) {
  # New .env from the example, with random JWT secrets instead of the placeholders.
  $secret = { node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))" }
  $hexKey = { node -e "console.log(require('crypto').randomBytes(32).toString('hex'))" }
  (Get-Content .env.example) `
    -replace '^JWT_ACCESS_SECRET=.*', "JWT_ACCESS_SECRET=$(& $secret)" `
    -replace '^JWT_REFRESH_SECRET=.*', "JWT_REFRESH_SECRET=$(& $secret)" `
    -replace '^UPLOADS_KEY=.*', "UPLOADS_KEY=$(& $hexKey)" |
    Set-Content -Encoding utf8 .env
  Write-Host "Created .env - set ADMIN_EMAIL and ADMIN_PASSWORD in it."
}
foreach ($d in 'mongo','redis','ollama','pnpm-store') { New-Item -ItemType Directory -Force "$Root\.data\$d" | Out-Null }
pnpm install
pnpm build
Write-Host "Setup done. Run scripts\dev.ps1"

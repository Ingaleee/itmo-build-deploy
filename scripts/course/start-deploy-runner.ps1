param()
$ErrorActionPreference='Stop'
$courseRoot=(Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Set-Location -LiteralPath $courseRoot
if ((Get-Content -LiteralPath package.json -Raw | ConvertFrom-Json).name -ne 'itmo-build-deploy') {throw 'Unexpected project'}
$courseRunnerPath=Join-Path $courseRoot '.cache/course/runner-windows'
$courseRunnerMeta=Get-Content -LiteralPath (Join-Path $courseRunnerPath 'metadata.json') -Raw | ConvertFrom-Json
if ($courseRunnerMeta.name -notmatch '^itmo-build-deploy-deploy-\d+$') {throw 'Unexpected runner identity'}
$courseRunnerJit=(Get-Content -LiteralPath (Join-Path $courseRunnerPath 'jit') -Raw).Trim()
if ($courseRunnerJit -notmatch '^[A-Za-z0-9+/=]+$') {throw 'Invalid JIT configuration'}
$env:COURSE_DEPLOY_ROOT=$courseRoot
Write-Output 'Starting one repository-scoped deployment job; the runner exits after completion'
Push-Location -LiteralPath $courseRunnerPath
try {
    & .\run.cmd --jitconfig $courseRunnerJit
    if ($LASTEXITCODE -ne 0) {throw "Deployment runner exited with code $LASTEXITCODE"}
} finally {
    Pop-Location
    $courseRunnerJit=$null
}

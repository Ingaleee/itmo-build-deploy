param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent)
function Invoke-CourseDocker {
    param([string[]]$Arguments)
    & docker @Arguments
    if ($LASTEXITCODE -ne 0) { throw 'Course Docker command failed' }
}
& node scripts/course/prepare.mjs
if ($LASTEXITCODE -ne 0) { throw 'Environment preparation failed' }
if (-not $SkipBuild) {
    Invoke-CourseDocker @('build', '-f', 'infra/Dockerfile.api', '-t', 'itmo-build-deploy-api:0.1.0', '.')
    Invoke-CourseDocker @('build', '-f', 'infra/Dockerfile.web', '-t', 'itmo-build-deploy-web:0.1.0', '.')
    Invoke-CourseDocker @('build', '-f', 'infra/Dockerfile.postgres', '-t', 'itmo-build-deploy-postgres:0.1.0', '.')
}
$courseCompose = @('compose', '--env-file', '.env.course', '-f', 'infra/course/compose.yaml')
Invoke-CourseDocker ($courseCompose + @('up', '-d', '--wait', 'db'))
Invoke-CourseDocker ($courseCompose + @('run', '--rm', 'storage-init'))
Invoke-CourseDocker ($courseCompose + @('run', '--rm', 'api', 'bundle', 'exec', 'rails', 'db:prepare', 'db:seed'))
Invoke-CourseDocker ($courseCompose + @('up', '-d', '--wait', 'api', 'gateway', 'worker', 'dispatcher', 'web', 'edge'))
& node scripts/course/check.mjs
if ($LASTEXITCODE -ne 0) { throw 'Course application verification failed' }
Write-Output 'Course MESH: http://localhost:3400'
Write-Output 'Acceptance: npm run course:accept:compose (recreates only the course DB container and preserves its volume)'

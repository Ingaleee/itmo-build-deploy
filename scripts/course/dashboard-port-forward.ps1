param()
$ErrorActionPreference='Stop'
Set-Location (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent)
$courseConfig='.cache/course/kubernetes-two-vm/kubeconfig.local'
if (-not (Test-Path $courseConfig)) {throw 'Install the two-VM cluster first'}
Write-Output 'Dashboard: https://127.0.0.1:3473. Keep this terminal running; Ctrl+C stops only this forward.'
& .cache/tools/kubectl/kubectl.exe --kubeconfig $courseConfig --context itmo-build-deploy-two-vm -n itmo-build-deploy-dashboard port-forward service/kubernetes-dashboard 3473:443 --address=127.0.0.1
if ($LASTEXITCODE -ne 0) {throw 'Dashboard port-forward stopped with an error'}

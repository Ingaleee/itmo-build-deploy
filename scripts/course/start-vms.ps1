param([string]$Terraform = '.cache/tools/terraform/terraform.exe')
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent)
$courseFreeMiB = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1024
if ($courseFreeMiB -lt 4608) {
    throw 'Need at least 4.5 GiB free RAM before starting two QEMU guests. Stop unused course stacks first or use another host.'
}
& node scripts/course/prepare-vms.mjs
if ($LASTEXITCODE -ne 0) { throw 'VM preparation failed' }
& docker build -f infra/course/Dockerfile.vm -t itmo-build-deploy-vm:0.1.0 .
if ($LASTEXITCODE -ne 0) { throw 'Hypervisor image build failed' }
& $Terraform -chdir=infra/course/terraform init -input=false
if ($LASTEXITCODE -ne 0) { throw 'Terraform init failed' }
& $Terraform -chdir=infra/course/terraform plan -input=false -out=course.tfplan
if ($LASTEXITCODE -ne 0) { throw 'Terraform plan failed' }
& $Terraform -chdir=infra/course/terraform apply -input=false course.tfplan
if ($LASTEXITCODE -ne 0) { throw 'Terraform apply failed' }
Write-Output 'SSH: student@127.0.0.1, VM1 port 3421, VM2 port 3422; key .cache/course/vms/id_ed25519'

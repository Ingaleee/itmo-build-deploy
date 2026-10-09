param([string]$Terraform = '.cache/tools/terraform/terraform.exe')
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent)
& node scripts/course/resource-guard.mjs 4608
if ($LASTEXITCODE -ne 0) { throw 'Insufficient memory for the two QEMU guests' }
& node scripts/course/prepare-vms.mjs
if ($LASTEXITCODE -ne 0) { throw 'VM preparation failed' }
& docker build -f infra/course/Dockerfile.vm -t itmo-build-deploy-vm:0.1.0 .
if ($LASTEXITCODE -ne 0) { throw 'Hypervisor image build failed' }
& $Terraform -chdir=infra/course/terraform init -input=false
if ($LASTEXITCODE -ne 0) { throw 'Terraform init failed' }
& $Terraform -chdir=infra/course/terraform plan -input=false -var=launch_guests=true -out=course.tfplan
if ($LASTEXITCODE -ne 0) { throw 'Terraform plan failed' }
& $Terraform -chdir=infra/course/terraform apply -input=false course.tfplan
if ($LASTEXITCODE -ne 0) { throw 'Terraform apply failed' }
Write-Output 'SSH: student@127.0.0.1, VM1 port 3421, VM2 port 3422; key .cache/course/vms/id_ed25519'

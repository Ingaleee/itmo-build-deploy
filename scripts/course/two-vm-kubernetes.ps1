param(
    [ValidateSet('Prepare','Start','Install','Verify','Stop')][string]$Action='Prepare',
    [ValidateSet('Native','Docker')][string]$Launcher='Native',
    [ValidateRange(2048,6144)][int]$ServerMemoryMiB=2048,
    [ValidateRange(1024,4096)][int]$WorkerMemoryMiB=1024
)
$ErrorActionPreference='Stop'
Set-Location (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent)

if ($Action -eq 'Prepare') {
    # File downloads and checksums only: never start a VM or contact its SSH.
    & node scripts/course/two-vm-kubernetes.mjs prepare
} elseif ($Action -eq 'Start') {
    if ($Launcher -eq 'Docker') {
        & node scripts/course/two-vm-launcher.mjs start
        if ($LASTEXITCODE -ne 0) {throw 'Docker QEMU launch failed'}
        exit 0
    }
    $courseNeeded=$ServerMemoryMiB+$WorkerMemoryMiB+768
    $courseAvailable=[math]::Floor((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024)
    if ($courseAvailable -lt $courseNeeded) {throw "Windows has $courseAvailable MiB available; $courseNeeded MiB required. Free memory yourself; other projects will not be stopped."}
    foreach ($courseVM in @('vm1','vm2')) {
        if (-not (Test-Path ".cache/course/vms/$courseVM/disk.qcow2")) {throw 'Prepare the original course Ubuntu VMs first; see RUNBOOK.md'}
    }
    & pwsh -NoProfile -File scripts/course/native-vm.ps1 -VMName vm1 -Action Start -MemoryMiB $ServerMemoryMiB -Accelerator tcg -ClusterNetwork
    if ($LASTEXITCODE -ne 0) {throw 'VM1 start failed'}
    & pwsh -NoProfile -File scripts/course/native-vm.ps1 -VMName vm2 -Action Start -MemoryMiB $WorkerMemoryMiB -Accelerator tcg -ClusterNetwork
    if ($LASTEXITCODE -ne 0) {throw 'VM2 start failed; VM1 is preserved. Use -Action Stop for a clean shutdown.'}
    Write-Output 'Both QEMU processes started. Ubuntu boot under TCG takes several minutes; next run -Action Install.'
} elseif ($Action -eq 'Stop') {
    if ($Launcher -eq 'Docker') {
        & node scripts/course/two-vm-launcher.mjs stop
        if ($LASTEXITCODE -ne 0) {throw 'Docker QEMU shutdown failed'}
        exit 0
    }
    # Preserve both disks and Kubernetes state; no uninstall/destroy operation.
    foreach ($courseVM in @('vm2','vm1')) {
        & pwsh -NoProfile -File scripts/course/native-vm.ps1 -VMName $courseVM -Action Stop
        if ($LASTEXITCODE -ne 0) {throw "$courseVM did not shut down cleanly; no process was forcibly terminated"}
    }
} else {
    & node scripts/course/two-vm-kubernetes.mjs $Action.ToLowerInvariant()
}
if ($LASTEXITCODE -ne 0) {throw "Two-VM Kubernetes action $Action failed"}

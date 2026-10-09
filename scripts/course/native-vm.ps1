param([ValidateSet('vm1','vm2')][string]$VMName='vm1', [ValidateSet('Start','Stop','RecoverPanic')][string]$Action='Start', [ValidateRange(0,6144)][int]$MemoryMiB=0, [ValidateSet('whpx','tcg')][string]$Accelerator='whpx')
$ErrorActionPreference='Stop'
if ($MemoryMiB -gt 0 -and $MemoryMiB -lt 1024) {throw 'Guest memory must be at least 1024 MiB'}
Set-Location (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent)
$courseRoot=(Get-Location).Path
$courseVM=Join-Path $courseRoot ".cache/course/vms/$VMName"
$courseQemu=(Resolve-Path .cache/tools/qemu/qemu-system-x86_64.exe).Path
$courseMetadata=Join-Path $courseVM 'native-process.json'
$coursePort=if ($VMName -eq 'vm1') {3421} else {3422}
if (Test-Path $courseMetadata) {
    $courseInfo=Get-Content $courseMetadata -Raw | ConvertFrom-Json
    $courseProcess=Get-Process -Id $courseInfo.pid -ErrorAction SilentlyContinue
    if ($courseProcess) {
        if ($courseProcess.Path -ne $courseQemu -or $courseProcess.StartTime.ToUniversalTime().Ticks -ne ([datetime]$courseInfo.started_at).ToUniversalTime().Ticks) {throw 'Native VM process identity mismatch'}
        if ($Action -eq 'Start') {Write-Output "$VMName already running"; exit 0}
        if ($Action -eq 'RecoverPanic') {
            if (-not (Select-String -LiteralPath (Join-Path $courseVM 'console.log') -Pattern 'end Kernel panic - not syncing')) {throw 'No kernel panic confirmed; use a graceful shutdown'}
            Copy-Item -LiteralPath (Join-Path $courseVM 'console.log') -Destination (Join-Path $courseVM 'panic-console.log')
            Stop-Process -Id $courseProcess.Id
            $courseProcess.WaitForExit()
            Copy-Item -LiteralPath (Join-Path $courseVM 'disk.qcow2') -Destination (Join-Path $courseVM 'disk.after-panic.qcow2')
            Write-Output "$VMName panic stopped; disk and diagnostic backup retained"
            exit 0
        }
        $courseKnownHosts='UserKnownHostsFile="'+($courseRoot.Replace('\','/')+'/.cache/course/vms/known_hosts')+'"'
        & ssh -o BatchMode=yes -o ConnectTimeout=30 -o $courseKnownHosts -i "$courseRoot/.cache/course/vms/id_ed25519" -p $coursePort student@127.0.0.1 'sudo shutdown -h now'
        if ($LASTEXITCODE -ne 0) {throw 'Guest shutdown failed; no process was forcibly terminated'}
        if (-not $courseProcess.WaitForExit(60000)) {throw 'Guest has not shut down yet'}
        Write-Output "$VMName shut down cleanly"
        exit 0
    }
}
if ($Action -eq 'Stop') {Write-Output "$VMName is not running natively"; exit 0}
$courseLauncherState=& docker inspect "itmo-build-deploy-$VMName" --format '{{.State.Running}}'
if ($courseLauncherState -eq 'true') {throw 'Stop the Docker QEMU launcher cleanly before switching hypervisors'}
$courseDisk=Join-Path $courseVM 'disk.qcow2'
if (-not (Test-Path "$courseDisk.before-native")) {Copy-Item -LiteralPath $courseDisk -Destination "$courseDisk.before-native"}
Push-Location $courseVM
try {
    & "$courseRoot/.cache/tools/qemu/qemu-img.exe" rebase -u -f qcow2 -F qcow2 -b ../ubuntu-base.img disk.qcow2
    if ($LASTEXITCODE -ne 0) {throw 'Relative backing path preparation failed'}
    $courseMemory=if ($MemoryMiB -gt 0) {$MemoryMiB} elseif ($VMName -eq 'vm1') {2048} else {1536}
    $courseRegistryPort=if ($VMName -eq 'vm1') {35441} else {35443}
    $courseWebPort=if ($VMName -eq 'vm1') {3430} else {3432}
    $courseCPU=if ($Accelerator -eq 'tcg') {'max'} else {'qemu64,-svm'}
    $courseVCPUs=if ($Accelerator -eq 'tcg') {2} else {1}
    $courseArguments=@('-machine','q35','-accel',$Accelerator,'-cpu',$courseCPU,'-smp',"$courseVCPUs",'-m',"$courseMemory",
        '-drive','file=disk.qcow2,if=virtio,format=qcow2','-drive','file=seed.iso,if=virtio,format=raw,readonly=on',
        '-netdev',"user,id=net0,hostfwd=tcp:127.0.0.1:$coursePort-:22,hostfwd=tcp:127.0.0.1:$courseRegistryPort-:5443,hostfwd=tcp:127.0.0.1:$courseWebPort-:3400",
        '-device','virtio-net-pci,netdev=net0','-display','none','-monitor','none','-serial','file:console.log')
    $courseProcess=Start-Process -FilePath $courseQemu -WorkingDirectory $courseVM -ArgumentList $courseArguments -WindowStyle Hidden -PassThru -RedirectStandardError (Join-Path $courseVM 'native.err') -RedirectStandardOutput (Join-Path $courseVM 'native.out')
    Start-Sleep -Seconds 3
    $courseProcess.Refresh()
    if ($courseProcess.HasExited) {Get-Content native.err; throw 'Native QEMU exited during startup'}
    @{pid=$courseProcess.Id; started_at=$courseProcess.StartTime.ToUniversalTime().ToString('o'); accelerator=$Accelerator; memory_mib=$courseMemory; ssh_port=$coursePort; vcpus=$courseVCPUs} | ConvertTo-Json | Set-Content $courseMetadata
    Write-Output "$VMName started with $Accelerator, SSH port $coursePort"
} finally {Pop-Location}

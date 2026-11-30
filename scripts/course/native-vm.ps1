param([ValidateSet('vm1','vm2')][string]$VMName='vm1', [ValidateSet('Start','Stop','RecoverPanic')][string]$Action='Start', [ValidateRange(0,6144)][int]$MemoryMiB=0, [ValidateSet('whpx','tcg')][string]$Accelerator='whpx', [switch]$ClusterNetwork)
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
        if ($Action -eq 'Start') {
            if ($ClusterNetwork -and -not $courseInfo.cluster_network) {throw 'VM is already running without the cluster NIC; shut it down cleanly before changing the network'}
            Write-Output "$VMName already running"; exit 0
        }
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
$courseClusterLauncherState=& docker inspect "itmo-build-deploy-k8s-$VMName" --format '{{.State.Running}}' 2>$null
if ($courseClusterLauncherState -eq 'true') {throw 'Stop the course Kubernetes QEMU launcher cleanly before opening the same disk natively'}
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
    $courseUserNetwork="user,id=net0,hostfwd=tcp:127.0.0.1:$coursePort-:22,hostfwd=tcp:127.0.0.1:$courseRegistryPort-:5443,hostfwd=tcp:127.0.0.1:$courseWebPort-:3400"
    if ($ClusterNetwork -and $VMName -eq 'vm1') {
        $courseUserNetwork+=',hostfwd=tcp:127.0.0.1:3464-:6443,hostfwd=tcp:127.0.0.1:3460-:30080'
    }
    $courseAcceleration=if ($Accelerator -eq 'tcg') {'tcg,thread=multi,tb-size=64'} else {$Accelerator}
    $courseArguments=@('-machine','q35','-accel',$courseAcceleration,'-cpu',$courseCPU,'-smp',"$courseVCPUs",'-m',"$courseMemory",
        '-drive','file=disk.qcow2,if=virtio,format=qcow2','-drive','file=seed.iso,if=virtio,format=raw,readonly=on',
        '-netdev',$courseUserNetwork,
        '-device','virtio-net-pci,netdev=net0','-display','none','-monitor','none','-serial','file:console.log')
    if ($ClusterNetwork) {
        # A separate Ethernet segment connects two real guests. Only Windows
        # loopback carries the QEMU socket; no TAP driver or host route is added.
        $courseLink=if ($VMName -eq 'vm1') {'listen'} else {'connect'}
        $courseMAC=if ($VMName -eq 'vm1') {'52:54:00:ab:cd:11'} else {'52:54:00:ab:cd:12'}
        $courseUUID=if ($VMName -eq 'vm1') {'b46b2540-82fd-4c4d-954b-000000000011'} else {'b46b2540-82fd-4c4d-954b-000000000012'}
        if ($VMName -eq 'vm2') {
            $coursePeerMetadata=Get-Content (Join-Path $courseRoot '.cache/course/vms/vm1/native-process.json') -Raw | ConvertFrom-Json
            $coursePeer=Get-Process -Id $coursePeerMetadata.pid -ErrorAction Stop
            if (-not $coursePeerMetadata.cluster_network -or $coursePeer.Path -ne $courseQemu -or $coursePeer.StartTime.ToUniversalTime().Ticks -ne ([datetime]$coursePeerMetadata.started_at).ToUniversalTime().Ticks) {throw 'Start course VM1 with its cluster NIC first'}
        }
        $courseArguments+=@('-uuid',$courseUUID,'-netdev',"socket,id=cluster0,$courseLink=127.0.0.1:3469",'-device',"virtio-net-pci,netdev=cluster0,mac=$courseMAC")
    }
    $courseProcess=Start-Process -FilePath $courseQemu -WorkingDirectory $courseVM -ArgumentList $courseArguments -WindowStyle Hidden -PassThru -RedirectStandardError (Join-Path $courseVM 'native.err') -RedirectStandardOutput (Join-Path $courseVM 'native.out')
    Start-Sleep -Seconds 3
    $courseProcess.Refresh()
    if ($courseProcess.HasExited) {Get-Content native.err; throw 'Native QEMU exited during startup'}
    @{pid=$courseProcess.Id; started_at=$courseProcess.StartTime.ToUniversalTime().ToString('o'); accelerator=$Accelerator; memory_mib=$courseMemory; ssh_port=$coursePort; vcpus=$courseVCPUs; cluster_network=[bool]$ClusterNetwork} | ConvertTo-Json | Set-Content $courseMetadata
    Write-Output "$VMName started with $Accelerator, SSH port $coursePort"
} finally {Pop-Location}

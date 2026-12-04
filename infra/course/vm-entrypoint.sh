#!/bin/sh
set -eu
cd /lab
exec 9> image-download.lock
flock 9
if [ ! -f ubuntu-base.img ]; then
  base=https://cloud-images.ubuntu.com/releases/noble/release
  curl --fail --location --retry 3 "$base/SHA256SUMS" -o SHA256SUMS
  curl --fail --location --retry 3 "$base/ubuntu-24.04-server-cloudimg-amd64.img" -o ubuntu-base.img.part
  expected=$(awk '$2 ~ /ubuntu-24.04-server-cloudimg-amd64.img$/ {print $1}' SHA256SUMS)
  test -n "$expected"
  printf '%s  %s\n' "$expected" ubuntu-base.img.part | sha256sum -c -
  mv ubuntu-base.img.part ubuntu-base.img
  printf '%s\n' "$expected" > ubuntu-base.sha256
fi
flock -u 9
cd "/lab/$VM_NAME"
if [ ! -f disk.qcow2 ]; then
  qemu-img create -f qcow2 -F qcow2 -b ../ubuntu-base.img disk.qcow2 24G
fi
if [ ! -f seed.iso ]; then
  cloud-localds seed.iso user-data meta-data
fi
network='user,id=net0,hostfwd=tcp:0.0.0.0:22-:22,hostfwd=tcp:0.0.0.0:5443-:5443,hostfwd=tcp:0.0.0.0:80-:3400'
set --
if [ "${VM_CLUSTER_NETWORK:-false}" = true ]; then
  case "$VM_NAME" in
    vm1)
      network="$network,hostfwd=tcp:0.0.0.0:6443-:6443,hostfwd=tcp:0.0.0.0:30080-:30080,hostfwd=tcp:0.0.0.0:30443-:30443"
      link='listen=0.0.0.0:3469'; mac=52:54:00:ab:cd:11
      uuid=b46b2540-82fd-4c4d-954b-000000000011 ;;
    vm2)
      link='connect=vm1:3469'; mac=52:54:00:ab:cd:12
      uuid=b46b2540-82fd-4c4d-954b-000000000012 ;;
    *) echo 'Unexpected course VM' >&2; exit 1 ;;
  esac
  set -- -uuid "$uuid" -netdev "socket,id=cluster0,$link" -device "virtio-net-pci,netdev=cluster0,mac=$mac"
fi
case "${VM_ACCELERATOR:-tcg}" in
  kvm)
    test -c /dev/kvm
    accelerator=kvm
    cpu=host
    ;;
  tcg)
    accelerator=tcg,thread=multi,tb-size=256
    cpu=max
    ;;
  *)
    echo 'VM_ACCELERATOR must be kvm or tcg' >&2
    exit 1
    ;;
esac
exec qemu-system-x86_64 -machine q35 -accel "$accelerator" \
  -cpu "$cpu" -smp "${VM_CPUS:-2}" -m "${VM_MEMORY:-1536}" \
  -drive file=disk.qcow2,if=virtio,format=qcow2 \
  -drive file=seed.iso,if=virtio,format=raw,readonly=on \
  -netdev "$network" -device virtio-net-pci,netdev=net0 "$@" -nographic

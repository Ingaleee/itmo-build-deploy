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
  qemu-img create -f qcow2 -F qcow2 -b /lab/ubuntu-base.img disk.qcow2 24G
fi
if [ ! -f seed.iso ]; then
  cloud-localds seed.iso user-data meta-data
fi
exec qemu-system-x86_64 -machine q35 -accel tcg,thread=multi \
  -cpu max -smp 2 -m "${VM_MEMORY:-1536}" \
  -drive file=disk.qcow2,if=virtio,format=qcow2 \
  -drive file=seed.iso,if=virtio,format=raw,readonly=on \
  -netdev user,id=net0,hostfwd=tcp:0.0.0.0:22-:22,hostfwd=tcp:0.0.0.0:5443-:5443,hostfwd=tcp:0.0.0.0:80-:3400 \
  -device virtio-net-pci,netdev=net0 -nographic

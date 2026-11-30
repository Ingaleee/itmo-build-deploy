#!/bin/sh
# Invoked with sudo only inside the two isolated coursework guests.
set -eu
role=${1:?Specify server or worker}
case "$role" in
  server) vm=vm1; address=172.29.240.11; mac=52:54:00:ab:cd:11; service=k3s ;;
  worker) vm=vm2; address=172.29.240.12; mac=52:54:00:ab:cd:12; service=k3s-agent ;;
  *) echo 'Unknown role' >&2; exit 1 ;;
esac
test "$(id -u)" = 0
test "$(hostname)" = "itmo-build-deploy-$vm"
test "$(uname -m)" = x86_64
test "$(systemd-detect-virt)" = qemu
test -f /home/student/itmo-build-deploy-k3s/k3s
test -f /home/student/itmo-build-deploy-k3s/k3s-airgap-images-amd64.tar.zst
cd /home/student/itmo-build-deploy-k3s
sha256sum --check --status SHA256SUMS

# Configure only the dedicated NIC. The NAT interface, SSH and Docker networks
# keep their addresses and routes. Netplan applies this configuration on reboot.
iface=''
for item in /sys/class/net/*; do
  if [ "$(cat "$item/address")" = "$mac" ]; then iface=${item##*/}; fi
done
test -n "$iface"
if [ "$iface" != course0 ]; then
  ip link set "$iface" down
  ip link set "$iface" name course0
fi
ip link set course0 up
ip address replace "$address/24" dev course0
install -d -m 0755 /etc/netplan
umask 077
cat > /etc/netplan/99-itmo-build-deploy-k3s.yaml <<NETPLAN
network:
  version: 2
  ethernets:
    course0:
      match:
        macaddress: "$mac"
      set-name: course0
      dhcp4: false
      addresses: [$address/24]
NETPLAN
netplan generate
modprobe overlay
modprobe br_netfilter
cat > /etc/sysctl.d/90-itmo-build-deploy-k3s.conf <<'SYSCTL'
net.ipv4.ip_forward=1
net.bridge.bridge-nf-call-iptables=1
net.bridge.bridge-nf-call-ip6tables=1
SYSCTL
sysctl -p /etc/sysctl.d/90-itmo-build-deploy-k3s.conf >/dev/null
# Do not silently disable a firewall or change a user's swap configuration.
if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then
  echo 'An active guest firewall needs explicit course0 rules; see the runbook.' >&2
  exit 1
fi
if [ "$(wc -l < /proc/swaps)" -gt 1 ]; then
  echo 'Swap is active in this guest. Configure it explicitly before installing K3s.' >&2
  exit 1
fi
install -d -m 0700 /etc/rancher/k3s
install -m 0600 "$role.yaml" /etc/rancher/k3s/config.yaml
if [ "$role" = worker ]; then
  test -s /etc/rancher/k3s/course-agent-token
elif ! test -s /etc/rancher/k3s/course-agent-secret; then
  openssl rand -hex 32 > /etc/rancher/k3s/course-agent-secret
fi
install -d -m 0755 /var/lib/rancher/k3s/agent/images
archive=/var/lib/rancher/k3s/agent/images/k3s-airgap-images-amd64.tar.zst
if ! test -f "$archive" || ! cmp -s k3s-airgap-images-amd64.tar.zst "$archive"; then
  install -m 0644 k3s-airgap-images-amd64.tar.zst "$archive"
fi
touch /var/lib/rancher/k3s/agent/images/.cache.json
install -m 0755 k3s /usr/local/bin/k3s
export INSTALL_K3S_SKIP_DOWNLOAD=true INSTALL_K3S_SKIP_START=true
if [ "$role" = server ]; then
  INSTALL_K3S_EXEC=server sh install.sh
else
  INSTALL_K3S_EXEC=agent sh install.sh
fi
# TCG is software emulation. Use classical TLS key agreement for this local
# lab rather than Go 1.25's much more expensive hybrid ML-KEM handshake.
# Certificate validation and TLS encryption remain enabled.
# https://go.dev/doc/godebug#go-124
install -d -m 0755 "/etc/systemd/system/$service.service.d"
printf '[Service]\nEnvironment=GODEBUG=tlsmlkem=0\n' > "/etc/systemd/system/$service.service.d/10-itmo-tcg.conf"
systemctl daemon-reload
# Nothing unrelated is stopped or replaced. This is the first installation or
# a repeat of the same pinned configuration in the dedicated course VM.
systemctl enable "$service" >/dev/null
systemctl restart "$service"
printf '%s\n' "$service installed in itmo-build-deploy-$vm; readiness is checked separately."

#!/bin/sh
# Apply only inside the already dedicated course WSL distribution. This does
# not stop Desktop, remove /run/docker.sock or change its rootful daemon.
set -eu
test "$(hostname)" = itmo-build-deploy-ci
test "$(id -un)" = student
test ! -e /mnt/c
export DOCKER_CONFIG="$HOME/.config/itmo-build-deploy-docker"
mkdir -p "$DOCKER_CONFIG"
chmod 700 "$DOCKER_CONFIG"
if ! test -f "$DOCKER_CONFIG/config.json"; then
  (umask 077; printf '{}\n' > "$DOCKER_CONFIG/config.json")
fi
sudo -n apt-get update -qq
sudo -n apt-get install -y --no-install-recommends uidmap dbus-user-session iproute2 iptables slirp4netns docker-ce-rootless-extras
uid=$(id -u)
awk -F: '$1=="student" && $3>=65536 {found=1} END {exit !found}' /etc/subuid
awk -F: '$1=="student" && $3>=65536 {found=1} END {exit !found}' /etc/subgid
sudo -n loginctl enable-linger student
export XDG_RUNTIME_DIR="/run/user/$uid"
export DBUS_SESSION_BUS_ADDRESS="unix:path=$XDG_RUNTIME_DIR/bus"
sudo -n systemctl start "user@$uid.service"
mkdir -p "$HOME/.config/docker"
if ! test -s "$HOME/.config/docker/daemon.json"; then
  umask 077
  printf '%s\n' '{"log-driver":"local","log-opts":{"max-size":"10m","max-file":"3"},"default-address-pools":[{"base":"172.30.128.0/17","size":24}]}' > "$HOME/.config/docker/daemon.json"
fi
if ! systemctl --user is-active --quiet docker; then
  systemctl --user reset-failed docker 2>/dev/null || true
  if ! test -f "$HOME/.config/systemd/user/docker.service"; then
    dockerd-rootless-setuptool.sh install --force
  fi
  systemctl --user start docker
fi
export DOCKER_HOST="unix://$XDG_RUNTIME_DIR/docker.sock"
test "$(docker info --format '{{.Name}}')" = itmo-build-deploy-ci
docker info --format '{{json .SecurityOptions}}' | grep -q rootless
docker info --format '{{.DockerRootDir}}' | grep -q '^/home/student/'
echo 'Dedicated rootless engine ready; rootful/Desktop sockets were not changed.'

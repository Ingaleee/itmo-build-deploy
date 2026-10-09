#!/bin/sh
set -eu
test "$(hostname)" = itmo-build-deploy-vm1
sudo -n apt-get update -qq
sudo -n apt-get install -y --no-install-recommends libkrb5-3 zlib1g liblttng-ust1t64 libssl3t64 libicu74 xz-utils
sudo -n usermod -aG docker student
mkdir -p /home/student/actions-runner
cd /home/student/actions-runner
if [ ! -f bin/Runner.Listener ]; then
  curl -fsSL --retry 3 https://github.com/actions/runner/releases/download/v2.338.0/actions-runner-linux-x64-2.338.0.tar.gz -o runner.tar.gz
  echo 'af4b794c1bc41d73d40535e3fe092a39f9679cd8d965954c2aca25a05ca41d32  runner.tar.gz' | sha256sum -c -
  tar -xzf runner.tar.gz
  rm runner.tar.gz
fi
if ! test "$(node --version 2>/dev/null || true)" = v22.23.3; then
  curl -fsSL --retry 3 https://nodejs.org/dist/v22.23.3/node-v22.23.3-linux-x64.tar.xz -o node.tar.xz
  echo 'df450af89261115ef9f9e3830c3eeb2cc9213b63c720b1af623cb5dcbe2e02de  node.tar.xz' | sha256sum -c -
  sudo -n tar -xJf node.tar.xz -C /opt
  for binary in node npm npx; do sudo -n ln -sf "/opt/node-v22.23.3-linux-x64/bin/$binary" "/usr/local/bin/$binary"; done
  rm node.tar.xz
fi
node --version
sudo -n docker --version
echo 'Repository-scoped JIT configuration must be provided separately; no host Docker socket or SSH private key is mounted.'

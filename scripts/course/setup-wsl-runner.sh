#!/bin/sh
set -eu
test "$(hostname)" = itmo-build-deploy-ci
test ! -e /mnt/c
test "$(id -u)" = 0
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y --no-install-recommends ca-certificates curl python3-venv
install -d -m 0755 /etc/apt/keyrings /etc/docker
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
cat > /etc/apt/sources.list.d/docker.sources <<'EOF'
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: noble
Components: stable
Architectures: amd64
Signed-By: /etc/apt/keyrings/docker.asc
EOF
apt-get update -qq
apt-get install -y --no-install-recommends docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
cat > /etc/docker/daemon.json <<'EOF'
{"bip":"172.29.241.1/24","default-address-pools":[{"base":"172.30.128.0/17","size":24}],"log-driver":"local","log-opts":{"max-size":"10m","max-file":"3"},"live-restore":true}
EOF
systemctl enable docker
systemctl restart docker
usermod -aG docker student
install -d -o student -g student /home/student/actions-runner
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
  tar -xJf node.tar.xz -C /opt
  for binary in node npm npx; do ln -sf "/opt/node-v22.23.3-linux-x64/bin/$binary" "/usr/local/bin/$binary"; done
  rm node.tar.xz
fi
if ! test -x /opt/course-ansible/bin/ansible-playbook; then
  python3 -m venv /opt/course-ansible
  /opt/course-ansible/bin/pip install ansible-core==2.19.8
  ln -sf /opt/course-ansible/bin/ansible-playbook /usr/local/bin/ansible-playbook
  ln -sf /opt/course-ansible/bin/ansible /usr/local/bin/ansible
fi
chown -R student:student /home/student/actions-runner
docker info --format '{{.Name}}'
echo 'Course WSL runner ready; no Windows mounts or interop.'

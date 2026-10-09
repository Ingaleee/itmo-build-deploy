#!/bin/sh
set -eu
test "$(hostname)" = itmo-build-deploy-ci
test ! -e /mnt/c
test "$(id -u)" = 0
version=19.4.1
checksum=5a159b36c5ff54fda9248e00bb0cdfb62c1112ab3741f5282c04a41e94da1306
temporary=$(mktemp)
trap 'rm -f "$temporary"' EXIT
curl -fsSL --retry 3 "https://s3.dualstack.us-east-1.amazonaws.com/gitlab-runner-downloads/v$version/binaries/gitlab-runner-linux-amd64" -o "$temporary"
printf '%s  %s\n' "$checksum" "$temporary" | sha256sum --check --status
install -m 0755 "$temporary" /usr/local/bin/gitlab-runner
install -d -m 0700 -o student -g student /home/student/gitlab-runner
gitlab-runner --version

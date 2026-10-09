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
# Ubuntu's default clear_console exits with an error in the noninteractive login
# shell used by the shell executor. Keep console clearing for interactive exits.
python3 - <<'PY'
from pathlib import Path
profile = Path('/home/student/.bash_logout')
old = 'if [ "$SHLVL" = 1 ]; then'
new = 'if [ "$SHLVL" = 1 ] && [ -t 0 ]; then'
if profile.exists():
    source = profile.read_text()
    if old in source:
        backup = profile.with_name('.bash_logout.course-backup')
        if not backup.exists():
            backup.write_text(source)
            backup.chmod(profile.stat().st_mode & 0o777)
            import os
            os.chown(backup, profile.stat().st_uid, profile.stat().st_gid)
        profile.write_text(source.replace(old, new))
PY
gitlab-runner --version

#!/usr/bin/env bash
set -euo pipefail
fetch() {
  local url=$1 file=$2 sha=$3
  [[ "$sha" =~ ^[a-f0-9]{64}$ ]] || return 1
  local cache_root="${RUNNER_TOOL_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}}/itmo-build-deploy-downloads"
  local cached="$cache_root/$sha"
  local partial="$cached.$$.partial"
  mkdir -p "$cache_root" "$(dirname "$file")"
  if [[ -f "$cached" ]] && printf '%s  %s\n' "$sha" "$cached" | sha256sum --check --status; then
    cp "$cached" "$file"
    return
  fi
  if ! curl -fsSL --retry 2 --connect-timeout 10 --max-time 120 "$url" -o "$partial"; then
    rm -f "$partial"
    return 1
  fi
  if ! printf '%s  %s\n' "$sha" "$partial" | sha256sum --check --status; then
    rm -f "$partial"
    return 1
  fi
  if ! mv "$partial" "$cached"; then
    rm -f "$partial"
    return 1
  fi
  cp "$cached" "$file"
}

main() {
  local directory="$PWD/.cache/tools-linux"
  mkdir -p "$directory"
  fetch \
    https://get.helm.sh/helm-v4.3.0-linux-amd64.tar.gz \
    "$directory/helm.tar.gz" \
    86584a54def73570558f66f5111cc53dfed56689637ae32c1201205d494f54fb
  tar -xzf "$directory/helm.tar.gz" -C "$directory"
  fetch \
    https://github.com/rhysd/actionlint/releases/download/v1.7.12/actionlint_1.7.12_linux_amd64.tar.gz \
    "$directory/actionlint.tar.gz" \
    8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8
  tar -xzf "$directory/actionlint.tar.gz" -C "$directory"
  fetch \
    https://dl.k8s.io/release/v1.35.5/bin/linux/amd64/kubectl \
    "$directory/kubectl" \
    90f75ea6ecc9ea5633262e1c0b83a40560003b30fc94a04cb099404fcef0c224
  chmod +x "$directory/kubectl"
  if ! fetch \
    https://releases.hashicorp.com/terraform/1.16.5/terraform_1.16.5_linux_amd64.zip \
    "$directory/terraform.zip" \
    2bc2fcfff033265c9e02ca0351f01794eb122f62a9b2a49a3294b9e49eaab5e4; then
    fetch \
      https://hashicorp-releases.yandexcloud.net/terraform/1.16.5/terraform_1.16.5_linux_amd64.zip \
      "$directory/terraform.zip" \
      2bc2fcfff033265c9e02ca0351f01794eb122f62a9b2a49a3294b9e49eaab5e4
  fi
  unzip -oq "$directory/terraform.zip" -d "$directory"
  echo "$directory" >> "$GITHUB_PATH"
  echo "$directory/linux-amd64" >> "$GITHUB_PATH"
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main
fi

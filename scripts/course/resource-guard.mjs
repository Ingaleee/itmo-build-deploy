import { freemem } from "node:os";
import { readFileSync, statfsSync } from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { run } from "./common.mjs";

export function requireWindowsHeadroom(availableBytes = freemem()) {
  // Guest RAM is checked against the shared WSL pool, not charged a second
  // time against Windows free RAM. Keep only a small Windows safety margin.
  assert.ok(availableBytes >= 512 * 1024 ** 2, "Windows needs 512 MiB of available headroom");
}

export function requireWorkspaceDisk(minimumGiB = 20, filesystem = statfsSync(".")) {
  const availableGiB = (Number(filesystem.bavail) * Number(filesystem.bsize)) / 1024 ** 3;
  assert.ok(Number.isFinite(availableGiB), "Workspace disk space is unavailable");
  assert.ok(
    availableGiB >= minimumGiB,
    `Workspace volume has ${availableGiB.toFixed(1)} GiB free; ${minimumGiB} GiB required. Free space before starting course builds or VMs; no files were deleted.`,
  );
  return { availableGiB, minimumGiB };
}

export function requireDockerMemory(minimumMiB) {
  const daemon = JSON.parse(run("docker", ["info", "--format", "{{json .}}"]).stdout);
  assert.equal(daemon.OSType, "linux", "The course requires a Linux Docker daemon");
  let available = freemem();
  let source = "Linux host MemAvailable";
  if (process.platform === "linux") {
    const match = readFileSync("/proc/meminfo", "utf8").match(/^MemAvailable:\s+(\d+) kB$/m);
    assert.ok(match, "Linux memory information is unavailable");
    available = Number(match[1]) * 1024;
  }
  if (process.platform === "win32") {
    assert.match(daemon.OperatingSystem, /Docker Desktop/, "Check remote daemon memory separately");
    const memory = run("wsl", ["-d", "docker-desktop", "--", "cat", "/proc/meminfo"]).stdout;
    const match = memory.match(/^MemAvailable:\s+(\d+) kB$/m);
    assert.ok(match, "Docker Desktop memory information is unavailable");
    available = Number(match[1]) * 1024;
    source = "Docker Desktop WSL MemAvailable";
  }
  const availableMiB = Math.floor(available / 1024 ** 2);
  console.log(`${source}: ${availableMiB} MiB available; ${minimumMiB} MiB required`);
  assert.ok(availableMiB >= minimumMiB, "Stop unused course stacks before starting this lab");
  return { source, availableMiB, minimumMiB };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const minimum = Number(process.argv[2]);
  assert.ok(Number.isFinite(minimum) && minimum > 0, "Supply a required memory budget in MiB");
  requireDockerMemory(minimum);
}

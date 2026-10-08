import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';

const config = JSON.parse(execFileSync('docker', ['compose', '--env-file', '.env.course', '-f', 'infra/course/compose.yaml', 'config', '--format', 'json'], { encoding: 'utf8' }));
assert.match(config.name, /^itmo-build-deploy-/);
assert.ok(config.services.db.volumes.some(v => v.type === 'volume'));
assert.match(config.services.api.environment.DATABASE_URL, /@db:5432\//);
const checks = [];
for (const route of ['/', '/ready', '/api/v1/session']) {
  let response;
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      response = await fetch(`http://127.0.0.1:3400${route}`, { signal: AbortSignal.timeout(10000) });
      if (response.status === 200) break;
    } catch (error) { if (attempt === 9) throw error; }
    await new Promise(resolve => setTimeout(resolve,1000));
  }
  assert.equal(response.status, 200, route);
  checks.push({ route, status: response.status });
}
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const rawContainers = execFileSync('docker', ['compose', '--env-file', '.env.course', '-f', 'infra/course/compose.yaml', 'ps', '--format', 'json'], { encoding: 'utf8' }).trim();
const containers = rawContainers.startsWith('[')
  ? JSON.parse(rawContainers)
  : rawContainers.split('\n').filter(Boolean).map(row => JSON.parse(row));
const evidence = {
  checked_at: new Date().toISOString(), revision,
  worktree_dirty: Boolean(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim()),
  environment: 'Windows Docker Desktop, isolated coursework Compose',
  project: config.name, http_checks: checks,
  services: containers.map(c => ({ service: c.Service, state: c.State, health: c.Health })),
  scope: 'Application run on Docker Desktop; this does not establish a separate Ubuntu VM or remote deployment.',
};
await writeFile('docs/course/evidence/compose.json', JSON.stringify(evidence, null, 2) + '\n');
console.log('Course application, backend readiness and session API passed');

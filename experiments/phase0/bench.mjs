import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { cpus } from 'node:os';
import commands from '../../scripts/phase0-workload.cjs';

const local = name => fileURLToPath(new URL(name, import.meta.url));
const linux = process.argv[2] ? resolve(process.argv[2]) : local('../../build/linux-demo');
const runs = Number(process.env.RUNS ?? 5);
if (!Number.isInteger(runs) || runs < 1 || runs > 50) throw Error('Use RUNS=1..50');
const backends = ['linux', 'python', 'javascript', 'shell'];
const samples = [];
for (let i = 0; i < runs; i++) {
  // Rotate launch order. Each child gets a fresh guest and process-wide RSS counter.
  for (const backend of backends) {
    const args = backend === 'linux'
      ? [local('../../scripts/phase0.cjs'), linux, '64', 'workspace']
      : [local('runtime.mjs'), backend];
    const child = spawnSync(process.execPath, args, {
      env: { ...process.env, PHASE0_SINGLE: '1', PHASE0_SUBSTITUTION: '0' },
      encoding: 'utf8', timeout: 45000, windowsHide: true,
    });
    try {
      if (child.error) throw child.error;
      const result = JSON.parse(child.stdout);
      if (child.status !== 0 || result.completed !== commands.length) throw Error(child.stdout);
      samples.push({ run: i + 1, backend, ...result, taskMs: result.elapsedMs - result.bootMs });
    } catch (e) {
      samples.push({ run: i + 1, backend, failure: String(e), stderr: child.stderr?.slice(-500) });
      process.exitCode = 1;
    }
  }
  backends.push(backends.shift());
}
function median(values) {
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  const center = (values.length - 1) / 2;
  return +((values[Math.floor(center)] + values[Math.ceil(center)]) / 2).toFixed(2);
}
const summary = backends.map(backend => {
  const passed = samples.filter(s => s.backend === backend && !s.failure);
  const fields = ['bootMs', 'taskMs', 'elapsedMs', 'peakMiB'];
  return { backend, passed: passed.length,
    ...Object.fromEntries(fields.map(f => [f, median(passed.map(s => s[f]))])) };
});
console.log(JSON.stringify({ node: process.version, platform: process.platform, cpu: cpus()[0].model,
  runs, summary, samples }, null, 2));

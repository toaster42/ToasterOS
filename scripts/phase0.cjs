// Run only trusted upstream runtime files. No host directories are mounted.
const fs = require('node:fs');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { randomBytes } = require('node:crypto');
const [root, memoryArg = '64', countArg = '10'] = process.argv.slice(2);
const memoryMiB = Number(memoryArg);
const workload = countArg === 'workspace' ? require('./phase0-workload.cjs') : null;
const iterations = workload ? workload.length : Number(countArg);
if (!root || !Number.isInteger(memoryMiB) || memoryMiB < 8 || memoryMiB > 512 ||
    !Number.isInteger(iterations) || iterations < 1 || iterations > 1000) {
  throw Error('Usage: node scripts/phase0.cjs <demo-or-work-directory> [MiB 8..512] [iterations 1..1000]');
}
const demo = fs.existsSync(path.join(root, 'linux.js'));
const runtime = demo ? root : path.join(root, 'upstream/runtime');
const variant = 'wasm32_nommu';
const install = path.join(root, 'workspace/install');
const kernel = demo ? path.join(root, 'vmlinux.wasm') : path.join(install, 'kernel-' + variant, 'vmlinux.wasm');
const initrd = demo ? path.join(root, 'initramfs.cpio.gz') : path.join(install, 'initramfs-' + variant, 'initramfs.cpio.gz');
const start = performance.now();
let memory, os, tail = '', ready = false, completed = 0, timer;
const single = process.env.PHASE0_SINGLE === '1';
const stats = { demo, memoryMiB, iterations, cpus: single ? 1 : 3, workers: 0, peakWorkers: 0 };
if (workload) stats.workload = 'workspace';
let active = 0;
function finish(error) {
  stats.completed = completed;
  stats.linearMiB = memory?.buffer.byteLength / 1048576;
  stats.elapsedMs = Math.round(performance.now() - start);
  stats.hostRssMiB = Math.round(process.memoryUsage().rss / 1048576);
  stats.peakMiB = process.resourceUsage().maxRSS / 1024;
  if (error) Object.assign(stats, { error: String(error), tail: tail.slice(-500) });
  console.log(JSON.stringify(stats));
  process.exit(error ? 1 : 0);
}
function deadline() {
  clearTimeout(timer);
  timer = setTimeout(() => finish('No progress for 15 seconds'), 15000);
}
const workerCode = `
  const { parentPort } = require('node:worker_threads');
  global.self = global;
  global.postMessage = message => parentPort.postMessage(message);
  parentPort.on('message', data => self.onmessage({ data }));
` + fs.readFileSync(path.join(runtime, 'linux-worker.js'), 'utf8');
class BrowserWorker extends Worker {
  constructor() {
    super(workerCode, { eval: true });
    stats.workers++;
    stats.peakWorkers = Math.max(stats.peakWorkers, ++active);
    this.on('exit', () => active--);
    this.on('message', data => this.onmessage({ data }));
    this.on('error', finish);
  }
}
class GuestMemory extends WebAssembly.Memory {
  constructor(options) {
    super({ ...options, maximum: memoryMiB * 16 });
    memory = this;
  }
}
const wasm = Object.create(WebAssembly, { Memory: { value: GuestMemory } });
const linux = new Function('Worker', 'WebAssembly',
  fs.readFileSync(path.join(runtime, 'linux.js'), 'utf8') + '\nreturn linux;')(BrowserWorker, wasm);
const marker = randomBytes(5).toString('hex');
function send() {
  // The complete marker must never appear in the echoed command.
  const previous = completed - 1;
  const check = process.env.PHASE0_SUBSTITUTION === '1'
    ? 'test "$(cat /work/n)" = ' + previous : 'grep -qx ' + previous + ' /work/n';
  const step = completed === 0 ? 'mkdir /work && echo 0 >/work/n' :
    check + ' && echo ' + completed + ' >/work/n';
  const command = workload ? workload[completed] : step + ' && echo ok | grep -q ok';
  os.key_input(command + ' && echo ' + marker + "'-'" + completed + '\r');
  deadline();
}
function output(s) {
  tail = (tail + s).slice(-4096);
  if (tail.includes('vfork() is not implemented')) finish('Missing vfork');
  if (!ready) {
    if (!tail.endsWith('# ')) return;
    stats.bootMs = Math.round(performance.now() - start);
    stats.version = tail.match(/Linux version (\S+)/)?.[1];
    ready = true;
    send();
  } else if (tail.includes(marker + '-' + completed + '\n') || tail.includes(marker + '-' + completed + '\r')) {
    tail = '';
    if (++completed === iterations) finish();
    send();
  }
}
async function boot() {
  deadline();
  const module = await WebAssembly.compile(fs.readFileSync(kernel));
  const args = demo ? [] : [variant];
  const cpuArgs = single ? 'maxcpus=1 ' : 'maxcpus=3 nohz_full=0,2-63 ' + (demo ? '' : 'rcu_nocbs=0,2-63 ');
  const cmdline = cpuArgs + 'root=/dev/ram0 rootfstype=ramfs init=/init console=hvc console=ttyS0';
  os = await linux('', ...args, module, cmdline, Uint8Array.from(fs.readFileSync(initrd)).buffer,
    () => {}, output);
}
boot().catch(finish);

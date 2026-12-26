import {commands} from './commands.mjs';
import {linux} from './kernel.mjs';
import {serialResult} from './checks.mjs';

export async function boot() {
  if (!self.crossOriginIsolated) throw Error('ISOLATION');
  if (typeof Worker !== 'function') throw Error('NESTED_WORKER');
  if (typeof SharedArrayBuffer === 'undefined' || typeof Atomics.wait !== 'function')
    throw Error('SHARED_WASM');

  let buffer = '', pending;
  const prompt = Promise.withResolvers();
  function output(text) {
    buffer = (buffer + text).slice(-8192);
    if (!pending) {
      if (buffer.endsWith('# ')) prompt.resolve();
      return;
    }
    try {
      const result = serialResult(buffer,pending.token);
      if (result === null) return;
      pending.resolve(result);
    } catch (error) { pending.reject(error); }
    pending = null;
  }
  const kernel = await WebAssembly.compileStreaming(fetch('./vmlinux.wasm'));
  const image = await (await fetch('./initramfs.bin')).arrayBuffer();
  // Nested workers inherit the isolated origin, without another network request per task.
  const runner = await (await fetch('./linux-worker.js')).text();
  const runnerURL = URL.createObjectURL(new Blob([runner], {type:'text/javascript'}));
  const os = await linux(runnerURL,kernel,
    'maxcpus=1 root=/dev/ram0 rootfstype=ramfs init=/init console=hvc console=ttyS0',
    image, () => {}, output);
  await prompt.promise;

  // A random token and shell-only concatenation keep command echo out of the parser.
  function exec(command) {
    const token = crypto.getRandomValues(new Uint32Array(1))[0].toString(16);
    buffer = '';
    pending = {token,...Promise.withResolvers()};
    os.key_input("echo " + token + "'-begin'; " + command + "; echo " + token + "'-end-'$?\r");
    return pending.promise;
  }
  return {
    step: i => exec(commands[i]),
    async readback() {
      const files = [];
      for (const path of ['/work/src/a','/work/src/b','/work/save']) files.push(await exec('cat ' + path));
      return files;
    },
    checkEmpty: () => exec('test ! -e /work'),
    reset: () => exec('rm -rf /work'),
  };
}

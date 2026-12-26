import assert from 'node:assert/strict';
import commands from '../../scripts/phase0-workload.cjs';

const backend = process.argv[2];
const start = performance.now();
const stats = { backend, completed: 0 };

async function python() {
  const { loadPyodide } = await import('pyodide');
  const vm = await loadPyodide();
  const code = [
    "from pathlib import Path\nsrc=Path('/work/src')\nsrc.mkdir(parents=True)\na,b=src/'a',src/'b'\nsave=src.parent/'save'\na.write_text('TODO:old\\n')\nb.write_text('keep\\n')",
    "assert [p.name for p in src.iterdir() if 'TODO' in p.read_text()] == ['a']",
    "save.write_text(a.read_text())\na.write_text(a.read_text().replace('old','new'))",
    "assert a.read_text()=='TODO:new\\n' and b.read_text()=='keep\\n'",
    "assert a.read_text()!='TODO:old\\n'",
    "a.write_text(save.read_text())\nassert a.read_text()=='TODO:old\\n'",
  ];
  return { step: i => vm.runPython(code[i]) };
}

async function javascript() {
  const { getQuickJS } = await import('quickjs-emscripten');
  const vm = (await getQuickJS()).newContext();
  // Explicitly expose a small text workspace, no Node filesystem in the guest.
  const files = new Map();
  const bindings = {
    read: path => files.get(path),
    write: (path, value) => { files.set(path, value); return ''; },
    list: prefix => JSON.stringify([...files.keys()].filter(p => p.startsWith(prefix))),
  };
  for (const [name, fn] of Object.entries(bindings)) {
    const handle = vm.newFunction(name, (...args) => vm.newString(fn(...args.map(arg => vm.getString(arg)))));
    vm.setProp(vm.global, name, handle);
    handle.dispose();
  }
  const code = [
    "const a='/work/src/a', b='/work/src/b', save='/work/save'; write(a,'TODO:old\\n'); write(b,'keep\\n'); true",
    "JSON.parse(list('/work/src/')).filter(p=>read(p).includes('TODO')).join()===a",
    "write(save,read(a)); write(a,read(a).replace('old','new')); true",
    "read(a)==='TODO:new\\n' && read(b)==='keep\\n'",
    "read(a)!=='TODO:old\\n'",
    "write(a,read(save)); read(a)==='TODO:old\\n'",
  ];
  return {
    step(i) {
      const value = vm.unwrapResult(vm.evalCode(code[i]));
      try { assert.equal(vm.dump(value), true); } finally { value.dispose(); }
    },
    close: () => vm.dispose(),
  };
}

async function shell() {
  const { Bash, defineCommand } = await import('just-bash');
  const check = defineCommand('toaster-check', async (_, ctx) => {
    const text = await ctx.fs.readFile('/work/src/a');
    return { stdout: '', stderr: '', exitCode: text === 'TODO:old\n' ? 0 : 1 };
  });
  const vm = new Bash({ customCommands: [check] });
  return {
    async step(i) {
      const result = await vm.exec(commands[i]);
      assert.equal(result.exitCode, 0, result.stderr || commands[i]);
    },
    async extras() {
      const find = await vm.exec("find /work/src -mindepth 1 -maxdepth 1 -type f -printf '%y\\t%s\\t%p\\n' | sort");
      stats.find = find.stdout === 'f\t5\t/work/src/b\nf\t9\t/work/src/a\n';
      stats.substitution = (await vm.exec('test "$(cat /work/src/a)" = TODO:old')).exitCode === 0;
      stats.hostCommand = (await vm.exec('toaster-check')).exitCode === 0;
    },
  };
}

const vm = await ({ python, javascript, shell })[backend]();
stats.bootMs = performance.now() - start;
for (let i = 0; i < commands.length; i++) {
  await vm.step(i);
  stats.completed++;
}
stats.elapsedMs = performance.now() - start;
stats.peakMiB = process.resourceUsage().maxRSS / 1024;
await vm.extras?.();
vm.close?.();
console.log(JSON.stringify(stats));

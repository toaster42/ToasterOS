import {loadPyodide} from './pyodide.mjs';
const code = [
  "from pathlib import Path\nsrc=Path('/work/src')\nsrc.mkdir(parents=True)\na,b=src/'a',src/'b'\nsave=src.parent/'save'\na.write_text('TODO:old\\n')\nb.write_text('keep\\n')",
  "assert [p.name for p in src.iterdir() if 'TODO' in p.read_text()] == ['a']",
  "save.write_text(a.read_text())\na.write_text(a.read_text().replace('old','new'))",
  "assert a.read_text()=='TODO:new\\n' and b.read_text()=='keep\\n'",
  "assert a.read_text()!='TODO:old\\n'",
  "a.write_text(save.read_text())\nassert a.read_text()=='TODO:old\\n'",
];
export async function boot() {
  const vm = await loadPyodide({indexURL:new URL('.', import.meta.url).href});
  if (!vm.runPython('__debug__')) throw Error('BOOT_FAILED');
  return {
    step(i) { vm.runPython(code[i]); },
    readback: () => ['/work/src/a','/work/src/b','/work/save'].map(p =>
      vm.FS.readFile(p,{encoding:'utf8'})),
    checkEmpty() { if (vm.FS.analyzePath('/work').exists) throw Error('STALE_STATE'); },
    reset() { vm.runPython('a.unlink(); b.unlink(); save.unlink(); src.rmdir(); src.parent.rmdir(); del a,b,save,src,Path'); },
  };
}

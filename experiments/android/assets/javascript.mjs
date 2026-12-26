import {getQuickJS} from 'quickjs-emscripten';

const code = [
  "const a='/work/src/a', b='/work/src/b', save='/work/save'; write(a,'TODO:old\\n'); write(b,'keep\\n'); true",
  "JSON.parse(list('/work/src/')).filter(p=>read(p).includes('TODO')).join()===a",
  "write(save,read(a)); write(a,read(a).replace('old','new')); true",
  "read(a)==='TODO:new\\n' && read(b)==='keep\\n'",
  "read(a)!=='TODO:old\\n'",
  "write(a,read(save)); read(a)==='TODO:old\\n'",
];
export async function boot() {
  const engine = await getQuickJS();
  const files = new Map();
  const bindings = {
    read: path => files.get(path),
    write: (path, value) => { files.set(path, value); return ''; },
    list: prefix => JSON.stringify([...files.keys()].filter(p => p.startsWith(prefix))),
  };
  function create() {
    const vm = engine.newContext();
    for (const [name, fn] of Object.entries(bindings)) {
      const handle = vm.newFunction(name, (...args) => vm.newString(fn(...args.map(arg => vm.getString(arg)))));
      vm.setProp(vm.global, name, handle);
      handle.dispose();
    }
    return vm;
  }
  let vm = create();
  return {
    step(i) {
      const value = vm.unwrapResult(vm.evalCode(code[i]));
      try { if (vm.dump(value) !== true) throw Error('STEP_FAILED'); }
      finally { value.dispose(); }
    },
    readback: () => ['/work/src/a','/work/src/b','/work/save'].map(p => files.get(p)),
    checkEmpty() { if (files.size) throw Error('STALE_STATE'); },
    reset() { vm.dispose(); files.clear(); vm = create(); },
  };
}

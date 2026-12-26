import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {digest, inventory, pinned, verifyInventory} from './pins.mjs';
import assert from 'node:assert/strict';

const here = fileURLToPath(new URL('.',import.meta.url));
const dist = join(here,'dist');
const demo = join(here,'../../../build/linux-demo');
const revision = '855319c0fed3b98e23979e364a1d6270322d3975';
assert.equal(execFileSync('git',['rev-parse','HEAD'],{cwd:demo,encoding:'utf8'}).trim(),revision);
mkdirSync(dist,{recursive:true});
const read = path => readFileSync(path,'utf8').replaceAll('\r\n','\n');
const put = (name,content) => writeFileSync(join(dist,name),content);
function checked(data,hash) {
  assert.equal(digest(data),hash,'Unexpected fixture or linux-wasm source');
  return data;
}

for (const name of ['index.html','bridge.mjs','worker.mjs','checks.mjs','python.mjs','linux.mjs']) {
  put(name,read(join(here,name)));
}
const nodeModules = join(here,'../node_modules');
for (const [pkg,version,license] of [
  ['quickjs-emscripten','0.32.0','MIT'],
  ['just-bash','3.6.5','Apache-2.0'],
  ['pyodide','314.0.8','MPL-2.0'],
]) {
  const meta = JSON.parse(read(join(nodeModules,pkg,'package.json')));
  assert.equal(meta.version,version);
  assert.equal(meta.license,license);
}
for (const name of ['pyodide.mjs','pyodide-lock.json','pyodide.asm.mjs','pyodide.asm.wasm','python_stdlib.zip']) {
  put(name,readFileSync(join(nodeModules,'pyodide',name)));
}
put('emscripten-module.wasm',readFileSync(join(nodeModules,'@jitl/quickjs-wasmfile-release-sync/dist/emscripten-module.wasm')));
for (const pkg of ['quickjs-emscripten','just-bash']) put(pkg+'-license.txt',read(join(nodeModules,pkg,'LICENSE')));
put('sources.txt',read(join(here,'sources.txt')));

const workload = join(here,'../../../scripts/phase0-workload.cjs');
checked(read(workload),'15b2affcfe417892df6e16a4a5198d2597606f024d5a1e30d6ce0864d685fbc5');
const {default:commands} = await import('../../../scripts/phase0-workload.cjs');
assert.equal(commands.length,6);
// Enforce a unique search result, rather than a grep pipeline that accepts extra hits.
commands[1] += ' && ! grep -q TODO /work/src/b';
put('commands.mjs','export const commands = '+JSON.stringify(commands)+';\n');
for (const name of ['javascript','shell']) {
  await build({entryPoints:[join(here,name+'.mjs')],outfile:join(dist,name+'.mjs'),
    minify:true,bundle:true,format:'esm',platform:'browser',alias:{'node:zlib':join(here,'zlib.mjs')},external:['./commands.mjs']});
}
const linux = checked(read(join(demo,'linux.js')),'9fd3191533a1184f59ad7fe0afa5380310002a1b01478515f2e03de18238f559');
assert.ok(linux.includes('maximum: 0x10000'));
put('kernel.mjs',linux.replace('maximum: 0x10000, // Allow the full 32-bit address space to be allocated.',
  'maximum: 1024, // ToasterOS change: 64 MiB cap.')+'\nexport {linux};\n');
put('linux-worker.js',checked(read(join(demo,'linux-worker.js')),'280aae4a0592514a21ee07f7a6c6de932424e62b45fccf8942047ae4a057ae93'));
put('vmlinux.wasm',checked(readFileSync(join(demo,'vmlinux.wasm')),'3fa6b28252b0d72c826991a8e2e95a9919a9e8ea46d2d38a6d28b91011353d39'));
// AAPT transparently expands assets named *.gz and drops the suffix.
put('initramfs.bin',checked(readFileSync(join(demo,'initramfs.cpio.gz')),'ad4b9a61052f91c61cff45df05dd60476ed1eeb79ca0e9773d5c9b6979b763c6'));
verifyInventory(pinned(),inventory(dist));
console.log('Verified offline files:',Object.keys(pinned()).length);

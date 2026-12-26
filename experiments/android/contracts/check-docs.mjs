import {readFileSync, existsSync} from 'node:fs'
import {dirname, resolve} from 'node:path'
import assert from 'node:assert/strict'

const read=path=>readFileSync(path,'utf8')
const guide='../phase0/android.md'
const text=read(guide)
const pkg=JSON.parse(read('package.json'))
for(const script of ['assets','smoke-assets','verify-apk','check-docs']) {
  assert.ok(text.includes('npm run '+script),script)
  assert.ok(existsSync(pkg.scripts[script].split(' ')[1]),script)
}
for(const required of ['npm ci --ignore-scripts','npm test','gradlew.bat :app:assembleRelease :app:lintRelease :app:testReleaseUnitTest',
  'adb devices -l','trace_processor_shell','model.litertlm','node host/cli.mjs all --profile local.json',
  'adb -s $serial uninstall org.toasteros.bench','liveVsNative','retainedVsNative'])
  assert.ok(text.includes(required),required)
for(const path of ['host/cli.mjs','gradlew.bat','host/profile.example.json']) assert.ok(existsSync(path),path)

for(const path of [guide,'../phase0/README.md','../../docs/cinchrt.md']) {
  for(const [,ref] of read(path).matchAll(/\]\(([^)]+)\)/g)) {
    if(/^https?:/.test(ref)) continue
    const [file,anchor]=ref.split('#')
    const target=resolve(dirname(path),file)
    assert.ok(existsSync(target),ref)
    if(anchor) assert.ok(read(target).split('\n').some(line=>line.startsWith('#')&&
      line.replace(/^#+\s+/,'').trim().toLowerCase().replace(/ /g,'-')===anchor),ref)
  }
}
console.log('Benchmark guides, links and command references verified')

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {unzipSync} from 'fflate';
import {digest,pinned,verifyInventory} from './pins.mjs';

const apk = process.argv[2] || 'app/build/outputs/apk/release/app-release.apk';
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
  join(process.env.LOCALAPPDATA,'Android','Sdk');
const tools = join(sdk,'build-tools','36.1.0');
const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME,'bin','java') : 'java';
execFileSync(java,['-jar',join(tools,'lib','apksigner.jar'),'verify','--verbose',apk],{stdio:'inherit'});
const manifest = execFileSync(join(tools,'aapt2'),['dump','badging',apk],{encoding:'utf8'});
assert.match(manifest,/package: name='org\.toasteros\.bench'/);
assert.match(manifest,/native-code: 'arm64-v8a'\s*$/m);
assert.doesNotMatch(manifest,/application-debuggable|android\.permission\.INTERNET/);
const bytes = readFileSync(apk);
const files = unzipSync(bytes, {filter: e => /^assets\/[^/]+$/.test(e.name)});
const actual = Object.fromEntries(Object.entries(files).map(([key,data]) => [key.slice(7),digest(data)]));
verifyInventory(pinned(),actual);
console.log('Verified ARM64 release package, pinned offline assets:',Object.keys(actual).length);
console.log('APK sha256:',digest(bytes));

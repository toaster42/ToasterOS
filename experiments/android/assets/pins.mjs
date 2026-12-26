import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export const pinned = () => JSON.parse(readFileSync(new URL('sha256.json', import.meta.url)));
export function inventory(dir) {
  return Object.fromEntries(readdirSync(dir).sort().map(name => [name, digest(readFileSync(join(dir,name)))]));
}
export function verifyInventory(expected, actual) {
  for (const path of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    if (actual[path] !== expected[path]) throw Error('Asset pin mismatch: ' + path);
  }
}

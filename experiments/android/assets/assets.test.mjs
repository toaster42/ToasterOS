import test from 'node:test';
import assert from 'node:assert/strict';
import { serialResult, validateFiles } from './checks.mjs';
import { verifyInventory } from './pins.mjs';

test('rejects extra bytes, wrong neighbor and missing backup', () => {
  const files = ['TODO:old\n','keep\n','TODO:old\n'];
  validateFiles(files);
  for (const [index,bad] of [[0,'TODO:old\n\n'],[1,'wrong\n'],[2,undefined]]) {
    assert.throws(() => validateFiles(files.with(index,bad)));
  }
});

test('echo cannot signal success and nonzero shell status fails', () => {
  const echo = "echo abcd'-begin'; cat /work/save; echo abcd'-end-'$?\r\n";
  const start = echo + 'abcd-begin\r\nTODO:old\r\nabcd-end-';
  assert.equal(serialResult(echo, 'abcd'), null);
  assert.equal(serialResult(start + '0', 'abcd'), null);
  assert.throws(() => serialResult(start + '10\r\n', 'abcd'));
  assert.equal(serialResult(start + '0\r\n', 'abcd'), 'TODO:old\n');
});

test('pinned inventory fails closed for changed bytes, missing and added files', () => {
  const a = {'index.html': 'a'};
  verifyInventory(a, a);
  for (const bad of [{}, {'index.html':'b'}, {...a, 'extra.js':'c'}]) {
    assert.throws(() => verifyInventory(a,bad));
  }
});

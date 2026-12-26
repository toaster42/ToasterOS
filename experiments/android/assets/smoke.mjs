// No server, device or network. Intercept every request from a local Chromium instance.
import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
import {extname} from 'node:path';
import {inventory,pinned,verifyInventory} from './pins.mjs';
import assert from 'node:assert/strict';

verifyInventory(pinned(),inventory('assets/dist'));
const browser = await chromium.launch({channel:process.env.BENCH_BROWSER || 'chrome', headless:true});
try {
  for (const runtimeId of ['javascript','shell','python','linux']) {
    const ctx = await browser.newContext();
    const origin = 'https://appassets.androidplatform.net';
    const seen = [];
    await ctx.route('**/*',async route => {
      const {origin:requested,pathname} = new URL(route.request().url());
      const name = pathname.slice(1);
      if (requested !== origin || !Object.hasOwn(pinned(),name)) {
        console.error('unexpected request',name);
        return route.abort();
      }
      seen.push(name);
      const contentType = {'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html',
        '.wasm':'application/wasm','.json':'application/json'}[extname(name)] || 'application/octet-stream';
      return route.fulfill({contentType,body:readFileSync('assets/dist/'+name),headers:{
        'Cross-Origin-Embedder-Policy':'require-corp','Cross-Origin-Opener-Policy':'same-origin',
        'Cross-Origin-Resource-Policy':'same-origin',
      }});
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.error(e.message));
    await page.goto(origin+'/index.html');
    assert.deepEqual(seen,['index.html','bridge.mjs']);
    try {
      await page.evaluate(async runtimeId => {
        const {port1,port2} = new MessageChannel();
        let i=0, expectedSteps=0;
        function request(op,step) {
          const id = op ? String(++i) : 'connected';
          return new Promise((resolve,reject) => {
            const timeout = setTimeout(() => reject(Error('Timeout: '+op)),30000);
            port1.onmessage = e => {
              const res = JSON.parse(e.data);
              clearTimeout(timeout);
              if (op === 'step') expectedSteps++;
              if (op === 'start' || op === 'probe') expectedSteps=0;
              if (!res.ok || res.id !== id || res.stepCalls !== expectedSteps)
                reject(Error([op,step,res.reasonCode,res.stepCalls].join(' ')));
              else resolve();
            };
            if (op) port1.postMessage(JSON.stringify({op,id,step,runtimeId}));
            else window.postMessage('connect',location.origin,[port2]);
          });
        }
        await request();
        await request('start');
        for (let job=0;job<2;job++) {
          if (job) await request('reset');
          await request('checkEmpty');
          for (let step=1;step<=6;step++) await request('step',step);
          await request('readback');
        }
        await request('close');
        await request('probe');
      }, runtimeId);
      console.log(runtimeId,'passed');
    } catch (e) {
      console.error(runtimeId, e.message, [...new Set(seen)]);
      process.exitCode=1;
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }

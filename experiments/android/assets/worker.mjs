import { validateFiles } from './checks.mjs';

let guest, completed = 0;
async function run({op, runtimeId, step}) {
  if (op === 'start' || op === 'probe') {
    if (guest || !['javascript','python','shell','linux'].includes(runtimeId)) throw Error('PROTOCOL');
    guest = await (await import('./' + runtimeId + '.mjs')).boot();
    if (op === 'probe') {
      await guest.checkEmpty();
      for (let i = 0; i < 6; i++) await guest.step(i);
      validateFiles(await guest.readback());
    }
  } else if (op === 'step' && step === completed + 1 && step <= 6) {
    await guest.step(completed++);
  } else if (op === 'readback' && completed === 6) {
    validateFiles(await guest.readback());
  } else if (op === 'checkEmpty') {
    await guest.checkEmpty();
  } else if (op === 'reset') {
    await guest.reset();
    completed = 0;
  } else throw Error('PROTOCOL');
}

self.onmessage = async ({data}) => {
  const {id} = data;
  try {
    await run(data);
    self.postMessage({id, ok:true});
  } catch (error) {
    const reasons = ['PROTOCOL','READBACK','STEP_FAILED','STALE_STATE','ISOLATION','SHARED_WASM','NESTED_WORKER'];
    const reasonCode = reasons.includes(error.message) ? error.message :
      (guest ? 'STEP_FAILED' : 'BOOT_FAILED');
    self.postMessage({id, ok:false, reasonCode});
  }
};

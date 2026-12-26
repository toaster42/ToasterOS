// The Android controller transfers one port to the pinned page origin.
let port, worker, active, pending;
let stepCalls = 0;
function reply(id, ok, reasonCode) {
  port.postMessage(JSON.stringify({id, ok, reasonCode, stepCalls}));
}
function shutdown() {
  worker?.terminate();
  worker = active = pending = undefined;
}

window.addEventListener('message', event => {
  if (port || event.data !== 'connect' || event.ports.length !== 1) return;
  port = event.ports[0];
  port.onmessage = ({data}) => {
    let request;
    try { request = JSON.parse(data); } catch { return; }
    const {id, op, runtimeId} = request;
    if (typeof id !== 'string') return;
    if (op === 'close') {
      shutdown();
      return reply(id, true);
    }
    if (pending || !['javascript','python','shell','linux'].includes(runtimeId)) {
      return reply(id, false, 'PROTOCOL');
    }
    if (!worker && (op === 'start' || op === 'probe')) {
      active = runtimeId;
      stepCalls = 0;
      try { worker = new Worker('worker.mjs', {type:'module'}); }
      catch { shutdown(); return reply(id, false, 'WORKER_UNAVAILABLE'); }
      worker.onerror = worker.onmessageerror = () => {
        const call = pending;
        shutdown();
        if (call) reply(call.id, false, 'WORKER_FAILURE');
      };
      worker.onmessage = ({data}) => {
        if (!pending || data.id !== pending.id) return;
        if (pending.op === 'probe' || !data.ok) shutdown();
        pending = undefined;
        reply(data.id, data.ok, data.reasonCode);
      };
    }
    if (!worker || runtimeId !== active) return reply(id, false, 'PROTOCOL');
    pending = request;
    worker.postMessage(request);
    if (op === 'step') stepCalls++;
  };
  reply('connected', true);
});

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { schedule, execute, journal, attempt, watchdog, observe } from './driver.mjs'
import { pss, rss, boundRenderers, snapshot, parseCounters } from './memory.mjs'
import { launch, rpcDeadline } from './device.mjs'

const profile = {runId:'phone1', seed:22, manifestId:'0'.repeat(64), delegate:'CPU',
  contextWindowRequested:4096, modelSha256:'f'.repeat(64), modelId:'model', quantization:'q4',finalists:['shell']}
const clock = Object.fromEntries(['t0','ready','t1','t2','t3','t4','t5','t6','closed']
  .map((k,i)=>[k,String(1000000*(i+1))]))
const mock = () => ({
  ops:[], wait:async()=>{}, sample:async()=>{ throw Error('unexpected memory dump') },
  async rpc(op) {
    this.ops.push(op)
    if (op === 'run') return {eventsNs: Object.fromEntries(Object.entries(clock).slice(0,8))}
    if (op === 'close') return {eventsNs:clock}
    if (op === 'resumeModel') return {modelResumed:true}
    return {pid:1123}
  }
})
const plan = schedule(profile,'matrix')
const row = pass => attempt(profile,plan.find(x=>x.pass===pass && x.condition==='resident' && x.runtimeId!=='native' && x.block===1),1)

test('malformed clock replies leave the last valid journal state intact',()=>{
  const r=row('timing')
  observe(r,{eventsNs:{t0:'10'}})
  const accepted=structuredClone(r)
  assert.throws(()=>observe(r,{eventsNs:{ready:'11',t1:'12',t3:'14'}}),/CLOCK/)
  assert.deepEqual(r,accepted)
})

test('whole-job watchdog allows probes without relaxing measured steps',()=>{
  assert.equal(rpcDeadline('probe'),150000)
  assert.equal(rpcDeadline('lifecycle'),360000)
  assert.equal(rpcDeadline('init'),180000)
  assert.equal(rpcDeadline('run','ready'),30000)
  assert.equal(rpcDeadline('run','t1'),15000)
  assert.equal(rpcDeadline('steps','t6'),15000)
})

test('seed rotation and PSS control precedence',()=>{
  assert.deepEqual(schedule(profile,'matrix'),plan)
  const timing = plan.filter(x=>x.pass==='timing' && x.condition==='resident')
  assert.equal(timing.length,84)
  assert.equal(timing[5].runtimeId,timing[8].runtimeId)
  const paired = plan.filter(x=>x.condition==='resident' && x.pass==='pss')
  assert.equal(paired.length,45)
  for (let i=0;i<45;i+=5) assert.equal(paired[i].runtimeId,'native')
  assert.equal(schedule(profile,'lifecycle').filter(x=>x.lifecycle.scenario==='repeat').length,60)
})
test('fresh process, watchdog and timing without profiler',async()=>{
  const calls=[]
  const fake = async (...args) => {
    calls.push(args.join(' '))
    if (args.includes('forward')) return '32001'
    return ''
  }
  await launch(fake,'0'.repeat(32))
  assert.ok(calls[0].includes('force-stop') && calls.some(x=>x.includes('am start')))
  await assert.rejects(watchdog(new Promise(()=>{}),5),/WATCHDOG/)
  const d=mock(), r=row('timing')
  await execute(d,r)
  assert.equal(r.timingMs.firstCall,2)
  assert.deepEqual(d.ops,['init','run','readback','close','resumeModel'])
  const lost=mock()
  lost.rpc = async op=>op==='resumeModel'?{modelResumed:false}:mock().rpc(op)
  await assert.rejects(execute(lost,row('timing')),/MODEL_LOST/)
})
test('interrupted resume is append-only and does not replace a failed primary',()=>{
  const dir=mkdtempSync(join(tmpdir(),'bench-'))
  try {
    let log=journal(dir,r=>r)
    const a=row('timing')
    log.start(a)
    log=journal(dir,r=>r)
    assert.equal(log.rows[0].status,'interrupted')
    const b=attempt(profile,a,2)
    log.start(b)
    log.finish({...b,status:'timeout',reasonCode:'WATCHDOG'})
    assert.equal(journal(dir,r=>r).rows.length,2)
    assert.notEqual(a.attemptId,b.attemptId)
  } finally {rmSync(dir,{recursive:true,force:true})}
})
test('PSS parser rejects unrelated bindings, recycled PID and missing totals',async()=>{
  assert.equal(pss('TOTAL PSS: 2,048 TOTAL RSS: 6600'),2048)
  assert.throws(()=>pss('TOTAL RSS: 6600'))
  const service = ' * ServiceRecord{af u0 com.android.webview/org.chromium.content.app.SandboxedProcessService0:0}\n    app=ProcessRecord{fa 55:com.google.android.webview:sandboxed_process0:u0i22}\n    Client AppBindRecord{ba ProcessRecord{ba 101:org.toasteros.bench/u0a212}}'
  assert.deepEqual(boundRenderers(service,101),[55])
  assert.deepEqual(boundRenderers(service,102),[])
  let start=100
  await assert.rejects(snapshot(async()=>[{pid:55,start:start++}],async()=> 'TOTAL PSS: 320'),/PROCESS_CHANGED/)
})
test('Perfetto simultaneous sums reject gaps, partial polls and PID reuse',()=>{
  const csv='[I] Loading trace\n"ts","pid","upid","bytes"\n1000000000,55,57,1048576.000000'
  assert.deepEqual(parseCounters(csv),[{ts:'1000000000',pid:55,upid:57,bytes:1048576}])
  assert.throws(()=>parseCounters(csv+'\n1000000000,55,57,'))
  const rows=[]
  for(let i=0;i<=22;i++) for(const pid of [55,56]) {
    rows.push({ts:String(1e9+i*2e8),pid,upid:pid+2,bytes:(i===pid-44?10:1)*1048576})
  }
  const measure=items=>rss(items,[55,56],'3000000000','3400000000')
  assert.deepEqual(measure(rows),{rssBaseline:2,rssPeak:11,rssDelta:9})
  assert.throws(()=>measure(rows.filter((_,i)=>i!==27)))
  assert.throws(()=>measure(rows.filter((_,i)=>![28,29].includes(i))))
  assert.throws(()=>measure([...rows,{...rows[5],upid:901}]))
})
test('resident PSS records model provenance and signed deltas against matching N only',async()=>{
  const d=mock(),r=row('pss')
  d.rpc=async op=>({
    init:{pid:111,prefillTokens:21,prefillProvenance:'measured',decodeTokens:16,
      decodeProvenance:'measured',contextWindowVerified:4096},
    start:{eventsNs:{t0:clock.t0,ready:clock.ready}},
    steps:{eventsNs:Object.fromEntries(Object.entries(clock).slice(0,8))},
    readback:{},close:{eventsNs:clock},resumeModel:{modelResumed:true}
  })[op]
  d.sample=async (_,phase)=>({B:300,R:320,F:340,C:297})[phase]
  const native={...r,status:'ok',runtimeId:'native',attemptId:'a'.repeat(32),memoryMiB:{N:290}}
  await execute(d,r,native)
  assert.equal(r.prefillProvenance,'measured')
  assert.equal(r.contextWindowVerified,4096)
  assert.equal(r.decodeTokens,16)
  assert.equal(r.memoryMiB.liveDelta,40)
  assert.equal(r.memoryMiB.retainedDelta,-3)
  assert.equal(r.memoryMiB.liveVsNative,50)
  assert.equal(r.memoryMiB.retainedVsNative,7)
  await assert.rejects(execute({...d,init:null},row('pss'),{...native,modelSha256:'0'.repeat(64)}),/NO_CONTROL/)
})
test('lifecycle rejects stale handles or silent replay',async()=>{
  for(const key of ['staleAccess','replayed']) {
    const d=mock()
    d.rpc=async op=>op==='lifecycle'?{job1Ms:1,job2Ms:2,staleAccess:false,replayed:false,[key]:true}:{pid:111}
    const a=attempt(profile,schedule(profile,'lifecycle')[0],1)
    await assert.rejects(execute(d,a),/STALE_STATE/)
  }
})

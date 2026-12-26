import { randomBytes } from 'node:crypto'
import { appendFileSync, readFileSync, existsSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { check } from './memory.mjs'

export const candidates=['javascript','shell','python','linux']
export const hex=()=>randomBytes(16).toString('hex')
const empty=keys=>Object.fromEntries(keys.split(' ').map(k=>[k,null]))
const times='t0 ready t1 t2 t3 t4 t5 t6 closed'
const timing='ready firstCall firstStep task total'
const memory='B R F C N readyDelta liveDelta retainedDelta liveVsNative retainedVsNative rssBaseline rssPeak rssDelta'

export function schedule(profile, mode) {
  const rows=[]
  let seed=profile.seed
  const next=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const add=(pass,condition,runtimeId,block,order,lifecycle=null)=>
    rows.push({pass,condition,runtimeId,block,order,rehearsal:block===0,lifecycle})
  if (mode==='probe') candidates.forEach((id,i)=>add('probe','unloaded',id,1,i+1))
  if (mode==='matrix') for (const condition of ['unloaded','resident']) {
    for (const [pass,blocks] of [['timing',20],['pss',8],['rss',8]]) {
      const order=[...candidates]
      for (let i=order.length-1;i>0;i--) {
        const j=Math.floor(next()*(i+1))
        ;[order[i],order[j]]=[order[j],order[i]]
      }
      for (let block=0;block<=blocks;block++) {
        let index=1
        if (condition==='resident' && pass==='pss') add(pass,condition,'native',block,index++)
        for (const id of order) add(pass,condition,id,block,index++)
        if (block) order.push(order.shift())
      }
    }
  }
  if (mode==='lifecycle') for (const id of profile.finalists) {
    let n=0
    for (const [strategy,scenario] of [['one_shot','repeat'],['turn','repeat'],['idle','repeat'],
      ['turn','cancel'],['turn','switch'],['turn','pressure']]) {
      for (let turn=1;turn<=(scenario==='repeat'?20:1);turn++) {
        add('lifecycle','resident',id,turn,++n,{strategy,scenario,turn,
          job1Ms:null,job2Ms:null,postCloseMiB:null,staleAccess:null,replayed:null})
      }
    }
  }
  return rows
}

export function attempt(p,job,number) {
  const {pass,condition,runtimeId,block,order,rehearsal,lifecycle}=job
  const resident=condition==='resident'
  return {
    schemaVersion:1,runId:p.runId,attemptId:hex(),taskId:'workspace-v1',attempt:number,
    block,order,seed:p.seed,rehearsal,pass,condition,runtimeId,
    inferenceBackendId:resident?'litertlm-android-0.19.1':null,
    ...Object.fromEntries(['delegate','modelId','modelSha256','quantization','contextWindowRequested']
      .map(k=>[k,resident?p[k]:null])),
    contextWindowVerified:null,prefillTokens:null,prefillProvenance:'unavailable',
    decodeTokens:null,decodeProvenance:'unavailable',
    status:'interrupted',reasonCode:'INTERRUPTED',completedSteps:0,validated:false,modelResumed:null,
    manifestId:p.manifestId,thermalStatus:'unknown',throttled:false,
    traceRef:null,samplesRef:null,nativeAttemptId:null,
    eventsNs:empty(times),timingMs:empty(timing),memoryMiB:empty(memory),
    lifecycle:lifecycle?{...lifecycle}:null
  }
}

export function journal(dir,validate) {
  const pending=join(dir,'pending.json'), path=join(dir,'attempts.jsonl')
  const rows=existsSync(path)?readFileSync(path,'utf8').trim().split('\n').filter(Boolean)
    .map(line=>validate(JSON.parse(line))):[]
  function finish(record) {
    validate(record)
    check(!rows.some(r=>r.attemptId===record.attemptId),'DUPLICATE_ATTEMPT')
    appendFileSync(path,JSON.stringify(record)+'\n',{flush:true})
    rows.push(record)
    unlinkSync(pending)
  }
  if (existsSync(pending)) {
    const record=JSON.parse(readFileSync(pending,'utf8'))
    if (!rows.some(r=>r.attemptId===record.attemptId)) finish(record)
    else unlinkSync(pending)
  }
  return {rows,finish,start(record) {
    writeFileSync(pending,JSON.stringify(validate(record)),{flag:'wx',flush:true})
  }}
}

export async function watchdog(promise,ms=30000) {
  let timer
  try {
    return await Promise.race([promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new Error('WATCHDOG')),ms)
    })])
  } finally { clearTimeout(timer) }
}

export function observe(r,reply) {
  if (reply.thermalStatus!=null) {
    const status=String(reply.thermalStatus)
    check(/^[0-6]$/.test(status),'THERMAL_UNKNOWN')
    r.thermalStatus=status
    r.throttled ||= Number(status)>0
  }
  // A rejected reply must leave the last valid prefix available for failure telemetry.
  const events={...r.eventsNs}
  for (const [k,t] of Object.entries(reply.eventsNs||{})) {
    check(Object.hasOwn(events,k) && typeof t==='string' && /^(0|[1-9]\d{0,18})$/.test(t),'CLOCK')
    check(events[k]===null || events[k]===t,'CLOCK')
    events[k]=t
  }
  let last=0n,missing=false,completed=0
  for (const [name,t] of Object.entries(events)) {
    if (t===null) {missing=true;continue}
    check(!missing && BigInt(t)>=last,'CLOCK')
    last=BigInt(t)
    if (/^t[1-6]$/.test(name)) completed=Number(name[1])
  }
  Object.assign(r.eventsNs,events)
  r.completedSteps=completed
}

export async function execute(d,r,native) {
  const {pass,runtimeId,condition,lifecycle:life,memoryMiB:m,eventsNs:t}=r
  const resident=condition==='resident'
  async function call(op,request={}) {
    const reply=await d.rpc(op,request,e=>observe(r,e))
    observe(r,reply)
    return reply
  }
  if (!d.init) {
    d.init=await call('init',{runtimeId,...(resident?{delegate:r.delegate,
      contextWindowRequested:r.contextWindowRequested,modelSha256:r.modelSha256}:{})})
    d.pid=d.init.pid
    check(Number.isSafeInteger(d.pid) && d.pid>0,'PROCESS_CHANGED')
    if (pass==='rss') await d.startTrace(r)
    await d.wait(2000)
  } else observe(r,{thermalStatus:d.init.thermalStatus})
  if (resident) for (const key of ['prefillTokens','decodeTokens','prefillProvenance','decodeProvenance','contextWindowVerified']) {
    if (d.init[key]!=null) r[key]=d.init[key]
  }

  const snap=async key=>{m[key]=await d.sample(r,key)}
  if (pass==='probe') await call('probe')
  else if (runtimeId==='native') await snap('N')
  else if (life) {
    const {strategy,scenario,turn}=life
    const res=await call('lifecycle',{strategy,scenario,turn})
    for (const key of ['job1Ms','job2Ms','staleAccess','replayed']) life[key]=res[key]??null
    check(life.staleAccess===false && life.replayed===false,'STALE_STATE')
    if (strategy!=='idle' && scenario==='repeat') {
      check([life.job1Ms,life.job2Ms].every(n=>Number.isFinite(n) && n>=0),'LIFECYCLE')
    }
    if (strategy==='idle') await d.wait(d.idleMs)
    await d.wait(2000)
    life.postCloseMiB=await d.sample(r,'C')
  } else {
    if (pass==='pss') {
      await snap('B')
      await call('start')
      await snap('R')
      await call('steps')
    } else await call('run')
    check(r.completedSteps===6,'CLOCK')
    if (pass!=='timing') await d.wait(2000)
    if (pass==='pss') await snap('F')
    if (pass==='rss') Object.assign(m,await d.stopTrace(r))
    await call('readback')
    await call('close')
    check(t.closed!==null,'CLOCK')
    if (pass==='pss') {
      await d.wait(2000)
      await snap('C')
      m.readyDelta=m.R-m.B
      m.liveDelta=m.F-m.B
      m.retainedDelta=m.C-m.B
      if (resident) {
        const keys=['runId','manifestId','pass','block','condition','contextWindowRequested',
          'modelId','modelSha256','quantization','delegate','inferenceBackendId','taskId']
        check(native?.status==='ok' && native.runtimeId==='native' && keys.every(k=>native[k]===r[k]) &&
          Number.isFinite(native.memoryMiB.N),'NO_CONTROL')
        r.nativeAttemptId=native.attemptId
        m.N=native.memoryMiB.N
        m.liveVsNative=m.F-m.N
        m.retainedVsNative=m.C-m.N
      }
    }
  }
  if (resident) {
    r.modelResumed=(await call('resumeModel')).modelResumed===true
    check(r.modelResumed,'MODEL_LOST')
  }
  if (pass==='timing') {
    const ms=(a,b)=>Number(BigInt(t[a])-BigInt(t[b]))/1e6
    r.timingMs={ready:ms('ready','t0'), firstCall:ms('t1','t0'), firstStep:ms('t1','ready'),
      task:ms('t6','ready'),total:ms('t6','t0')}
  }
  Object.assign(r,{status:'ok',validated:true,reasonCode:null})
}

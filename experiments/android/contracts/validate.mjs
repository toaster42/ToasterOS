import { Buffer } from 'node:buffer'

export function requireValid(value,field) {
  if (!value) throw new Error('Invalid v1 field: '+field)
}
const check=requireValid
const bool=x=>typeof x==='boolean'
const uint=x=>Number.isSafeInteger(x)&&x>=0
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(x)
const hex=(x,length)=>typeof x==='string'&&x.length===length&&/^[a-f0-9]+$/.test(x)
const maybe=(x,test)=>x===null||test(x)
const one=(x,choices)=>choices.split(' ').includes(x)

function shape(obj,names) {
  const keys=names.split(' ')
  check(obj && typeof obj==='object' && !Array.isArray(obj) &&
    Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k)),names)
}

function stream(s) {
  shape(s,'text capturedBytes totalBytes truncated coverage')
  check(typeof s.text==='string' && Buffer.byteLength(s.text)===s.capturedBytes,'capturedBytes')
  check(maybe(s.totalBytes,uint) && (s.totalBytes===null||s.totalBytes>=s.capturedBytes),'totalBytes')
  check(maybe(s.truncated,bool) && one(s.coverage,'COMPLETE LIMITED_BY_PRODUCER UNKNOWN'),'coverage')
  if(s.totalBytes!==null) check(s.truncated===(s.totalBytes>s.capturedBytes),'truncated')
  if(s.coverage==='COMPLETE') check(s.truncated===false && s.totalBytes===s.capturedBytes,'COMPLETE')
  if(s.coverage==='LIMITED_BY_PRODUCER') check(s.truncated===true,'LIMITED_BY_PRODUCER')
}

export function execution(r) {
  shape(r,'schemaVersion callId streamMode status exitCode stdout stderr combined workspaceEffect mutatedPaths')
  check(r.schemaVersion===1 && id(r.callId),'execution')
  check(one(r.status,'EXITED TIMED_OUT CANCELLED STARTUP_ERROR ERROR') &&
    maybe(r.exitCode,Number.isSafeInteger) && (r.status!=='STARTUP_ERROR'||r.exitCode===null),'exit')
  check(one(r.streamMode,'SEPARATE COMBINED NONE'),'streamMode')
  for(const k of ['stdout','stderr','combined']) {
    if(r.streamMode===(k==='combined'?'COMBINED':'SEPARATE')) stream(r[k])
    else check(r[k]===null,k)
  }
  check(one(r.workspaceEffect,'ISOLATED KNOWN_PATHS UNKNOWN_MUTATION') &&
    Array.isArray(r.mutatedPaths) && (r.mutatedPaths.length>0)===(r.workspaceEffect==='KNOWN_PATHS'),'workspaceEffect')
  for(const path of r.mutatedPaths) check(typeof path==='string' &&
    !/[\\:\x00-\x1f]/.test(path) && path.split('/').every(part=>part&&part!=='.'&&part!=='..'),'mutatedPaths')
  return r
}

const fields='schemaVersion runId attemptId taskId attempt block order seed rehearsal pass condition runtimeId '+
  'inferenceBackendId delegate modelId modelSha256 quantization contextWindowRequested contextWindowVerified '+
  'prefillTokens prefillProvenance decodeTokens decodeProvenance status reasonCode completedSteps validated '+
  'modelResumed manifestId thermalStatus throttled traceRef samplesRef nativeAttemptId eventsNs timingMs memoryMiB lifecycle'
const reasons={
  interrupted:'INTERRUPTED', timeout:'TIMEOUT WATCHDOG', crash:'DISCONNECTED RENDERER_LOST',
  invalid:'BAD_MODEL INVALID STALE_STATE CLOCK', model_lost:'MODEL_LOST', unsupported:'UNSUPPORTED',
  cancelled:'CANCELLED', incomplete:'INCOMPLETE NO_CONTROL TOOL_ERROR NO_BINDING POLL_GAP PROCESS_CHANGED LAUNCH_FAILED'
}

function checkModel(r,resident,ok) {
  if(resident) {
    check(id(r.modelId)&&hex(r.modelSha256,64)&&id(r.quantization)&&one(r.delegate,'CPU GPU')&&
      r.inferenceBackendId==='litertlm-android-0.19.1','model')
    check([4096,8192].includes(r.contextWindowRequested)&&maybe(r.contextWindowVerified,x=>uint(x)&&x>0),'window')
    check(maybe(r.modelResumed,bool)&&(!ok||r.modelResumed===true),'modelResumed')
  } else {
    for(const key of ['delegate','inferenceBackendId','modelId','modelSha256','quantization',
      'contextWindowRequested','contextWindowVerified','modelResumed']) check(r[key]===null,key)
  }
  for(const key of ['prefill','decode']) {
    const n=r[key+'Tokens'], provenance=r[key+'Provenance']
    check(one(provenance,'unavailable measured estimated') && (provenance==='unavailable'?n===null:resident&&uint(n)),key)
  }
}

const clock='t0 ready t1 t2 t3 t4 t5 t6 closed'
function checkEvents(r,ordinary,ok) {
  const t=r.eventsNs
  shape(t,clock)
  let last=0n,gap=false,count=0
  for(const key of clock.split(' ')) {
    if(t[key]===null) {gap=true; continue}
    check(ordinary&&!gap&&typeof t[key]==='string'&&/^\d{1,19}$/.test(t[key])&&BigInt(t[key])>=last,key)
    last=BigInt(t[key])
    if(/^t[1-6]$/.test(key)) count++
  }
  check(r.completedSteps===count&&(!ok||!ordinary||!gap),'steps')
  const m=r.timingMs
  shape(m,'ready firstCall firstStep task total')
  for(const [key,end,start] of [['ready','ready','t0'],['firstCall','t1','t0'],['firstStep','t1','ready'],
    ['task','t6','ready'],['total','t6','t0']]) {
    check(m[key]===(ok&&r.pass==='timing'?Number(BigInt(t[end])-BigInt(t[start]))/1e6:null),key)
  }
}

function checkMemory(r,resident,native,ok) {
  const m=r.memoryMiB
  shape(m,'B R F C N readyDelta liveDelta retainedDelta liveVsNative retainedVsNative rssBaseline rssPeak rssDelta')
  const pss=r.pass==='pss',rss=r.pass==='rss'
  const paired=pss&&resident&&!native
  const allowed=new Set(rss?['rssBaseline','rssPeak','rssDelta']:[])
  if(pss&&!native) for(const k of ['B','R','F','C','readyDelta','liveDelta','retainedDelta']) allowed.add(k)
  if(native||paired) allowed.add('N')
  if(paired) {allowed.add('liveVsNative');allowed.add('retainedVsNative')}
  for(const [key,value] of Object.entries(m)) {
    if(!allowed.has(key)) check(value===null,key)
    else if(ok||value!==null) {
      check(Number.isFinite(value),key)
      if(one(key,'B R F C N rssBaseline rssPeak')) check(value>0,key)
    }
  }
  for(const [k,a,b] of [['readyDelta','R','B'],['liveDelta','F','B'],['retainedDelta','C','B'],
    ['liveVsNative','F','N'],['retainedVsNative','C','N'],['rssDelta','rssPeak','rssBaseline']]) {
    if(m[k]!==null) check(m[a]!==null&&m[b]!==null&&m[k]===m[a]-m[b],k)
  }
  check(paired&&m.N!==null?hex(r.nativeAttemptId,32):r.nativeAttemptId===null,'nativeAttemptId')
  check(r.traceRef===null?!(ok&&rss):rss&&r.traceRef===r.attemptId+'.perfetto-trace','traceRef')
  check(r.samplesRef===null?!(ok&&(pss||r.lifecycle)):(pss||rss||r.lifecycle)&&r.samplesRef===r.attemptId+'.json','samplesRef')
}

function checkLife(r,ok) {
  const l=r.lifecycle
  if(r.pass!=='lifecycle') return check(l===null,'lifecycle')
  shape(l,'strategy scenario turn job1Ms job2Ms postCloseMiB staleAccess replayed')
  check(one(l.strategy,'one_shot turn idle')&&one(l.scenario,'repeat cancel switch pressure')&&
    l.turn===r.block && l.turn>=1&&l.turn<=20 && (l.scenario==='repeat'||(l.strategy==='turn'&&l.turn===1)),'scenario')
  for(const k of ['job1Ms','job2Ms','postCloseMiB']) check(maybe(l[k],n=>Number.isFinite(n)&&n>=0),k)
  for(const k of ['staleAccess','replayed']) check(ok?l[k]===false:maybe(l[k],bool),k)
  if(ok) {
    check(l.postCloseMiB>0,'postCloseMiB')
    if(l.strategy!=='idle'&&l.scenario==='repeat') check(l.job1Ms!==null&&l.job2Ms!==null,'jobs')
  }
}

export function validate(r) {
  shape(r,fields)
  check(r.schemaVersion===1&&id(r.runId)&&hex(r.manifestId,64)&&hex(r.attemptId,32)&&r.taskId==='workspace-v1','identity')
  check(uint(r.block)&&r.rehearsal===(r.block===0)&&uint(r.order)&&r.order>0&&
    uint(r.attempt)&&r.attempt>0&&uint(r.seed)&&r.seed<=4294967295,'schedule')
  const resident=r.condition==='resident',native=r.runtimeId==='native',ok=r.status==='ok'
  check(one(r.pass,'probe timing pss rss lifecycle')&&one(r.condition,'resident unloaded')&&
    one(r.runtimeId,'native javascript python shell linux'),'pass')
  check((!native||resident&&r.pass==='pss')&&(r.pass!=='probe'||!resident&&r.block===1)&&
    (r.pass!=='lifecycle'||resident),'control')
  check(r.validated===ok&&(ok?r.reasonCode===null:typeof r.status==='string'&&Object.hasOwn(reasons,r.status)&&
    one(r.reasonCode,reasons[r.status])),'status')
  check(one(r.thermalStatus,'unknown 0 1 2 3 4 5 6')&&bool(r.throttled)&&
    (one(r.thermalStatus,'unknown 0')||r.throttled),'thermalStatus')
  checkModel(r,resident,ok)
  checkEvents(r,!native&&one(r.pass,'timing pss rss'),ok)
  checkLife(r,ok)
  checkMemory(r,resident,native,ok)
  return r
}

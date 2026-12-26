import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { validate, report } from '../contracts/index.mjs'
import { bridge, device, identity, nominal } from './device.mjs'
import { attempt, candidates, execute, journal, schedule } from './driver.mjs'
import { check } from './memory.mjs'

const read=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
const hash=data=>createHash('sha256').update(data).digest('hex')
const [mode,opt,file]=process.argv.slice(2)
check(['probe','matrix','lifecycle','report','all'].includes(mode) && opt==='--profile' && file,
  'Usage: node host/cli.mjs probe|matrix|lifecycle|report|all --profile local.json')
const p=read(file)
for(const key of ['deviceAlias','runId','quantization','modelId']) {
  check(typeof p[key]==='string' && /^[A-Za-z0-9_-]{1,64}$/.test(p[key]),'INVALID_PROFILE_'+key)
}
check(['GPU','CPU'].includes(p.delegate) && [4096,8192].includes(p.contextWindowRequested) &&
  /^[a-f0-9]{64}$/.test(p.modelSha256) && Number.isSafeInteger(p.seed) && p.seed>=0 &&
  p.seed<=4294967295 && typeof p.serial==='string' && p.serial.length &&
  typeof p.traceProcessor==='string' && p.traceProcessor.length && typeof p.output==='string' && p.output.length,
  'INVALID_PROFILE')
check(Array.isArray(p.finalists) && p.finalists.every(id=>candidates.includes(id)) &&
  new Set(p.finalists).size===p.finalists.length,'INVALID_FINALISTS')
const keys=['firstCall','liveDelta','retainedDelta','liveVsNative','retainedVsNative']
const budgets=Object.fromEntries(keys.map(k=>[k,p.budgets?.[k]??null]))
check(keys.every(k=>budgets[k]===null || Number.isFinite(budgets[k])),'INVALID_BUDGET')
const dir=join(p.output,p.runId)
const manifest=join(dir,'manifest.json')
const abi=Object.fromEntries(['deviceAlias','runId','seed','modelId','modelSha256','quantization',
  'delegate','contextWindowRequested'].map(k=>[k,p[k]]))
const adb=bridge(p)
const shared={...abi,budgets,protocol:1,litertlm:'0.19.1',promptId:'count-1-100',maxOutput:16,
  scheduleId:hash(JSON.stringify(schedule(p,'matrix'))),
  driverId:hash(['cli','device','driver','memory'].map(name=>readFileSync(new URL('./'+name+'.mjs',import.meta.url))).join(''))}
const existing=existsSync(manifest)?read(manifest):null
const hardware=mode==='report'?existing?.hardware:await identity(adb,p)
check(hardware,'MISSING_MANIFEST')
const serialized=JSON.stringify({shared,hardware},null,2)
if (existing) check(serialized===JSON.stringify(existing,null,2),'MANIFEST_CHANGED_USE_NEW_RUN_ID')
else {
  mkdirSync(dir,{recursive:true})
  writeFileSync(manifest,serialized,{flag:'wx'})
}
p.manifestId=hash(serialized)
const log=journal(dir,validate)
check(log.rows.every(r=>r.manifestId===p.manifestId && r.runId===p.runId),'WRONG_RUN')

const statuses={
  DISCONNECTED:'crash',RENDERER_LOST:'crash',UNSUPPORTED:'unsupported',MODEL_LOST:'model_lost',
  TIMEOUT:'timeout',WATCHDOG:'timeout',INVALID:'invalid',CLOCK:'invalid',STALE_STATE:'invalid',
  BAD_MODEL:'invalid',NO_CONTROL:'incomplete',TOOL_ERROR:'incomplete',NO_BINDING:'incomplete',
  POLL_GAP:'incomplete',PROCESS_CHANGED:'incomplete',LAUNCH_FAILED:'incomplete'
}
function fail(r,err) {
  const code=Object.hasOwn(statuses,err.message)?err.message:'INCOMPLETE'
  r.reasonCode=code
  r.status=statuses[code]??'incomplete'
  r.validated=false
  for(const key of Object.keys(r.timingMs)) r.timingMs[key]=null
}

const matches=(a,b)=>a.runtimeId===b.runtimeId && a.pass===b.pass &&
  a.condition===b.condition && a.block===b.block && a.order===b.order
const group=job=>[job.runtimeId,job.lifecycle?.strategy,job.lifecycle?.scenario].join('/')
async function run(phase) {
  const jobs=schedule(p,phase)
  const permitted=new Set(log.rows.filter(r=>r.pass==='probe' && r.status==='ok').map(r=>r.runtimeId))
  if (phase!=='probe') check(permitted.size,'RUN_PROBE_FIRST')
  if (phase==='lifecycle') check(p.finalists.length && p.finalists.every(id=>permitted.has(id)),'MISSING_FINALISTS')
  let d
  for (const [i,job] of jobs.entries()) {
    if (phase!=='probe' && job.runtimeId!=='native' && !permitted.has(job.runtimeId)) continue
    const past=log.rows.filter(r=>matches(r,job))
    if (past.length && past.at(-1).status!=='interrupted') continue
    const r=attempt(p,job,past.length+1)
    const control=log.rows.findLast(a=>a.runtimeId==='native' && a.block===r.block)
    if (!d) await nominal(adb)
    log.start(r)
    try {
      // Never silently restart a long-lived session after losing its state.
      check(d || !r.lifecycle || r.lifecycle.turn===1,'STALE_STATE')
      d??=await device(p,dir,adb)
      if (r.lifecycle?.strategy==='idle') {
        const active=log.rows.findLast(a=>a.runtimeId===r.runtimeId && a.lifecycle?.turn===r.lifecycle.turn &&
          a.lifecycle.scenario==='repeat' && a.lifecycle.strategy==='turn')
        check(active?.status==='ok','NO_CONTROL')
        d.idleMs=active.lifecycle.job1Ms+active.lifecycle.job2Ms
      }
      await execute(d,r,control)
    } catch (err) {fail(r,err)}
    const keep=r.lifecycle && jobs[i+1] && group(r)===group(jobs[i+1])
    if (d && (!keep || r.status!=='ok')) {
      try { await d.dispose(r) } catch (err) { fail(r,err) }
      d=null
    }
    log.finish(r)
    console.log(phase,r.pass,r.block,r.runtimeId,r.status,r.reasonCode??'')
    if (r.lifecycle && keep && r.status!=='ok') throw Error('BROKEN_SESSION_USE_NEW_RUN_ID')
    if (['BAD_MODEL','DISCONNECTED','TOOL_ERROR','LAUNCH_FAILED'].includes(r.reasonCode)) {
      throw Error(r.reasonCode)
    }
  }
}

if (mode==='all') {
  await run('probe')
  await run('matrix')
  if (p.finalists.length) await run('lifecycle')
} else if (mode!=='report') await run(mode)
if (mode==='report'||mode==='all') {
  const summary=report(log.rows,budgets)
  writeFileSync(join(dir,'report.json'),JSON.stringify(summary,null,2)+'\n')
  console.log(join(dir,'report.json'))
}

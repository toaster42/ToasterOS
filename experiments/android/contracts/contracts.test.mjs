import test from 'node:test'
import assert from 'node:assert/strict'
import { attempt, schedule } from '../host/driver.mjs'
import { validate, execution, report } from './index.mjs'

const profile = {runId:'fixture', manifestId:'a'.repeat(64), seed:123, modelId:'test',
  modelSha256:'b'.repeat(64), quantization:'q4', delegate:'CPU', contextWindowRequested:4096,
  finalists:['javascript']}
const budgets = {firstCall:18, liveDelta:5, retainedDelta:-1, liveVsNative:15, retainedVsNative:9}
const jobs = ['probe','matrix','lifecycle'].flatMap(mode => schedule(profile,mode))
function fixture() {
  const rows = []
  for (const job of jobs) {
    const row = attempt(profile,job,1)
    const {pass,block,runtimeId:id,memoryMiB:m,condition,lifecycle} = row
    Object.assign(row,{status:'ok',reasonCode:null,validated:true,thermalStatus:'0'})
    if (condition==='resident') row.modelResumed=true
    if (pass==='pss' || lifecycle || pass==='rss') row.samplesRef=row.attemptId+'.json'
    if (id==='native') m.N=90
    else if (lifecycle) Object.assign(lifecycle,{job1Ms:10,job2Ms:7,postCloseMiB:100,staleAccess:false,replayed:false})
    else if (pass!=='probe') {
      row.completedSteps=6
      const t=block || 1
      let ns=9007199254740993n
      for (const name of Object.keys(row.eventsNs)) {
        row.eventsNs[name]=String(ns)
        ns+=BigInt(name==='ready'?t-1:1)*1000000n
      }
      if (pass==='timing') Object.assign(row.timingMs,{ready:1,firstCall:t,firstStep:t-1,task:t+4,total:t+5})
      if (pass==='rss') {
        row.traceRef=row.attemptId+'.perfetto-trace'
        Object.assign(m,{rssBaseline:120,rssPeak:120+t,rssDelta:t})
      }
      if (pass==='pss') {
        Object.assign(m,{B:100,R:102,F:105,C:99,readyDelta:2,liveDelta:5,retainedDelta:-1})
        if (condition==='resident') {
          row.nativeAttemptId=rows.find(r=>r.runtimeId==='native'&&r.block===block).attemptId
          Object.assign(m,{N:90,liveVsNative:15,retainedVsNative:9})
        }
      }
    }
    rows.push(row)
  }
  return rows
}

test('closed telemetry rejects leaks, bad provenance, clock and derived costs',()=>{
  const rows=fixture()
  const r=rows.find(x=>x.pass==='timing'&&x.condition==='resident')
  assert.equal(validate(r),r)
  for (const delta of [{stdout:'private'}, {eventsNs:{...r.eventsNs,t1:'1'}},
    {prefillTokens:10}, {contextWindowRequested:null}, {modelResumed:false},
    {timingMs:{...r.timingMs,firstCall:99}}, {memoryMiB:{...r.memoryMiB,raw:'private'}},
    {traceRef:'../other'}, {status:'timeout',reasonCode:null}])
    assert.throws(()=>validate({...r,...delta}))
  const pss=rows.find(x=>x.nativeAttemptId)
  assert.throws(()=>validate({...pss,memoryMiB:{...pss.memoryMiB,retainedDelta:1}}))
  const pending=attempt(profile,jobs[0],1)
  assert.equal(validate(pending),pending)
})

test('execution fixtures enforce stream shapes, UTF-8, producer loss and workspace confinement',()=>{
  const empty={schemaVersion:1,callId:'abc',streamMode:'NONE',status:'STARTUP_ERROR',exitCode:null,
    stdout:null,stderr:null,combined:null,workspaceEffect:'ISOLATED',mutatedPaths:[]}
  const stream={text:'π',capturedBytes:2,totalBytes:2,truncated:false,coverage:'COMPLETE'}
  const combined={...empty,streamMode:'COMBINED',combined:stream,status:'EXITED',exitCode:0}
  const separate={...combined,streamMode:'SEPARATE',combined:null,stdout:stream,stderr:stream,
    exitCode:1,workspaceEffect:'KNOWN_PATHS',mutatedPaths:['src/x']}
  for (const row of [empty,combined,separate,{...empty,status:'CANCELLED'},
    {...combined,status:'TIMED_OUT',exitCode:null,combined:{...stream,coverage:'LIMITED_BY_PRODUCER',totalBytes:null,truncated:true}},
    {...combined,status:'ERROR',exitCode:null,combined:{...stream,coverage:'UNKNOWN',totalBytes:null,truncated:null}}])
    assert.equal(execution(row),row)
  for (const row of [{...combined,stdout:stream},{...empty,exitCode:1},{...combined,combined:{...stream,capturedBytes:1}},
    {...combined,combined:{...stream,coverage:'LIMITED_BY_PRODUCER'}},{...separate,mutatedPaths:['../escape']},
    {...separate,mutatedPaths:[]},{...empty,mutatedPaths:['src/x']},{...empty,status:'ok'}])
    assert.throws(()=>execution(row))
})

test('paired report rejects incorrect controls and mixed profiles',()=>{
  const rows=fixture()
  const r=rows.find(x=>x.nativeAttemptId)
  r.nativeAttemptId=rows.find(x=>x.runtimeId==='native'&&x.block!==r.block).attemptId
  assert.throws(()=>report(rows,budgets))
  const other=fixture()
  other.at(-1).contextWindowRequested=8192
  assert.throws(()=>report(other,budgets))
  assert.throws(()=>report([rows[0],rows[0]],budgets))
})

test('primary p90, worst memory and lifecycle gates reject missing or failed evidence',()=>{
  const rows=fixture()
  const summary=report(rows,budgets)
  assert.equal(summary.candidates.javascript.qualified,true)
  assert.equal(summary.candidates.linux.qualified,false)
  const resident=summary.candidates.javascript.resident
  assert.deepEqual(resident.timing.firstCall,{count:20,min:1,max:20,median:10.5,p90:18})
  assert.equal(resident.pss.retainedDelta.max,-1)
  assert.equal(resident.rss.rssPeak.max,128)
  assert.equal(summary.pairs.find(x=>x.condition==='resident').firstCall.count,20)
  for(const limits of [{}, {...budgets,firstCall:17},{...budgets,liveVsNative:14}])
    assert.equal(report(rows,limits).candidates.javascript.qualified,false)
  assert.equal(report(rows.slice(0,-1),budgets).candidates.javascript.qualified,false)
  const i=rows.findIndex(r=>r.pass==='timing'&&r.condition==='resident'&&r.runtimeId==='javascript'&&r.block===2)
  rows.push({...rows[i],attempt:2,attemptId:'c'.repeat(32)})
  rows[i]=attempt(profile,rows[i],1)
  const candidate=report(rows,budgets).candidates.javascript
  assert.equal(candidate.resident.timing.firstCall.count,19)
  assert.equal(candidate.resident.timing.failures.interrupted,1)
  assert.equal(candidate.qualified,false)
})

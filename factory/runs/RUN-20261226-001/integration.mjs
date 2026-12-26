import {schedule, attempt, execute} from '../../../experiments/android/host/driver.mjs'
import {validate,report} from '../../../experiments/android/contracts/index.mjs'
import assert from 'node:assert/strict'
const p={runId:'fixture',modelId:'fixture',modelSha256:'0'.repeat(64),delegate:'CPU',contextWindowRequested:4096,quantization:'q4',seed:1,manifestId:'a'.repeat(64),finalists:['python']}
const clock=Object.fromEntries('t0 ready t1 t2 t3 t4 t5 t6 closed'.split(' ').map((k,i)=>[k,String(9007199254740993n+BigInt(i)*1000000n)]))
const rows=[]
for (const mode of ['probe','matrix','lifecycle']) for(const job of schedule(p,mode)) {
 const r=attempt(p,job,1)
 validate(r)
 const fake={
  wait:async()=>{},startTrace:async()=>{},
  sample:async(row,key)=>{row.samplesRef=row.attemptId+'.json';return {N:90,B:100,R:102,F:105,C:99}[key]},
  stopTrace:async row=>{row.traceRef=row.attemptId+'.perfetto-trace';return {rssPeak:123,rssBaseline:115,rssDelta:8}},
  rpc:async op=>({pid:123,thermalStatus:0,modelResumed:true,eventsNs:Object.fromEntries(Object.entries(clock).slice(0,({run:8,steps:8,start:2,close:9})[op]??0)),staleAccess:false,replayed:false,job1Ms:2,job2Ms:1})
 }
 const n=rows.find(x=>x.runtimeId==='native'&&x.block===r.block)
 await execute(fake,r,n)
 validate(r)
 rows.push(r)
}
const budgets={firstCall:3,liveDelta:10,retainedDelta:0,liveVsNative:20,retainedVsNative:10}
assert.ok(rows.length>300)
console.log(rows.length,'synthetic records accepted')
console.log(JSON.stringify(report(rows,budgets)).slice(-800))

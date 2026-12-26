import {schedule,candidates} from '../host/driver.mjs'
import {validate,requireValid as check} from './validate.mjs'

const identity=r=>[r.pass,r.condition,r.runtimeId,r.block,r.order,r.lifecycle?.strategy,r.lifecycle?.scenario].join('/')
const metrics={
  timing:['ready','firstCall','firstStep','task','total'],
  pss:['B','R','F','C','N','readyDelta','liveDelta','retainedDelta','liveVsNative','retainedVsNative'],
  rss:['rssBaseline','rssPeak','rssDelta'],
  lifecycle:['job1Ms','job2Ms','postCloseMiB']
}

function stats(values) {
  const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b)
  const count=sorted.length, mid=Math.floor(count/2)
  if(!count) return null
  return {count,min:sorted[0],max:sorted.at(-1),
    median:count%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2,p90:sorted[Math.ceil(.9*count)-1]}
}

function summarize(rows,pass) {
  const ok=rows.filter(r=>r.status==='ok')
  const failures={}
  for(const r of rows) if(r.status!=='ok') failures[r.status]=(failures[r.status]??0)+1
  const summary={attempts:rows.length,passed:ok.length,failures,throttled:rows.filter(r=>r.throttled).length}
  for(const key of metrics[pass]??[]) {
    summary[key]=stats(ok.map(r=>r.timingMs[key]??r.memoryMiB[key]??r.lifecycle?.[key]))
  }
  return summary
}

function pair(left,right,condition,rows) {
  const paired={left,right,condition}
  const good=rows.filter(r=>r.condition===condition&&r.status==='ok')
  const baseline=new Map(good.filter(r=>r.runtimeId===right).map(r=>[r.pass+'/'+r.block,r]))
  const matches=good.filter(r=>r.runtimeId===left).map(r=>[r,baseline.get(r.pass+'/'+r.block)])
    .filter(([a,b])=>b&&a.contextWindowVerified===b.contextWindowVerified)
  for(const key of ['firstCall','total','liveDelta','retainedDelta','liveVsNative','retainedVsNative','rssPeak']) {
    const values=[]
    for(const [a,b] of matches) {
      const x=a.timingMs[key]??a.memoryMiB[key], y=b.timingMs[key]??b.memoryMiB[key]
      if(Number.isFinite(x)&&Number.isFinite(y)) values.push(x-y)
    }
    paired[key]=stats(values)
  }
  return paired
}

function audit(rows,jobs) {
  const slots=new Set(jobs.map(identity))
  const byId=new Map(), numbers=new Map()
  const resident=rows.find(r=>r.condition==='resident')
  for(const r of rows) {
    validate(r)
    for(const key of ['manifestId','seed','runId']) check(r[key]===rows[0][key],key)
    if(r.condition==='resident') {
      for(const key of ['delegate','contextWindowRequested','modelSha256','modelId','quantization'])
        check(r[key]===resident[key],key)
    }
    const slot=identity(r)
    check(slots.has(slot)&&!byId.has(r.attemptId),'schedule identity')
    check(r.attempt===(numbers.get(slot)??0)+1,'attempt order')
    numbers.set(slot,r.attempt)
    if(r.nativeAttemptId!==null) {
      const n=byId.get(r.nativeAttemptId)
      check(n?.status==='ok'&&n.runtimeId==='native'&&n.block===r.block&&
        n.memoryMiB.N===r.memoryMiB.N&&n.contextWindowVerified===r.contextWindowVerified,'paired N')
    }
    byId.set(r.attemptId,r)
  }
}

// One manifest per report. Never replace a failed first attempt with a successful retry.
export function report(rows,budgets={}) {
  check(Array.isArray(rows)&&rows.length,'attempts')
  const profile={seed:rows[0].seed,finalists:candidates}
  const jobs=['probe','matrix','lifecycle'].flatMap(mode=>schedule(profile,mode))
  audit(rows,jobs)
  const primary=rows.filter(r=>!r.rehearsal&&r.attempt===1)
  const controls=primary.filter(r=>r.runtimeId==='native')
  const result={runId:rows[0].runId,manifestId:rows[0].manifestId,
    allAttempts:summarize(rows),rehearsals:summarize(rows.filter(r=>r.rehearsal)),
    retries:summarize(rows.filter(r=>r.attempt>1)),native:summarize(controls,'pss'),
    candidates:{},pairs:[]}
  for(const [index,id] of candidates.entries()) {
    const selected=primary.filter(r=>r.runtimeId===id)
    const expected=jobs.filter(r=>r.runtimeId===id&&!r.rehearsal)
    const c={probe:summarize(selected.filter(r=>r.pass==='probe')),lifecycle:{},blockers:[]}
    for(const condition of ['resident','unloaded']) {
      c[condition]={}
      for(const pass of ['timing','pss','rss']) {
        c[condition][pass]=summarize(selected.filter(r=>r.condition===condition&&r.pass===pass),pass)
      }
      for(const other of candidates.slice(index+1)) result.pairs.push(pair(id,other,condition,primary))
    }
    const life=selected.filter(r=>r.lifecycle)
    for(const strategy of ['one_shot','turn','idle']) {
      c.lifecycle[strategy]=summarize(life.filter(r=>r.lifecycle.strategy===strategy&&r.lifecycle.scenario==='repeat'),'lifecycle')
    }
    for(const scenario of ['switch','cancel','pressure'])
      c.lifecycle[scenario]=summarize(life.filter(r=>r.lifecycle.scenario===scenario),'lifecycle')
    const stages=[...selected,...controls]
    if(selected.length!==expected.length||controls.length!==8) c.blockers.push('incomplete_schedule')
    if(stages.some(r=>r.status!=='ok')) c.blockers.push('failed_primary')
    if(stages.some(r=>r.throttled||r.thermalStatus==='unknown')) c.blockers.push('thermal')
    const windows=new Set(stages.filter(r=>r.condition==='resident').map(r=>r.contextWindowVerified))
    if(windows.size>1) c.blockers.push('inconsistent_window')
    const observed={firstCall:c.resident.timing.firstCall?.p90}
    for(const key of ['liveDelta','retainedDelta','liveVsNative','retainedVsNative'])
      observed[key]=c.resident.pss[key]?.max
    for(const [key,value] of Object.entries(observed)) {
      if(!Number.isFinite(budgets?.[key])||!Number.isFinite(value)||value>budgets[key]) c.blockers.push(key)
    }
    c.qualified=c.blockers.length===0
    result.candidates[id]=c
  }
  return result
}

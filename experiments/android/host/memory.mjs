// PID lifetimes are compared before and after every acquisition, never by name alone.
export function check(value, reason='INCOMPLETE') {
  if (!value) throw new Error(reason)
  return value
}

export function pss(text) {
  const match = text.match(/\bTOTAL PSS:\s*([\d,]+)/) || text.match(/^\s*TOTAL\s+([\d,]+)/m)
  check(match,'NO_PSS')
  const amount=Number(match[1].replaceAll(',',''))
  check(Number.isSafeInteger(amount) && amount > 0,'NO_PSS')
  return amount
}

export const packageName='org.toasteros.bench'
export function boundRenderers(text,pid) {
  const result = new Set()
  for (const block of text.split(/^\s*\* ServiceRecord\{/m).slice(1)) {
    const name=block.split('\n')[0]
    if (!/SandboxedProcessService/i.test(name)) continue
    const remote=block.match(/^\s*app=ProcessRecord\{\S+\s+(\d+):[^\n]*sandboxed_process/im)
    const clients=[...block.matchAll(/^\s*Client .*?ProcessRecord\{\S+\s+(\d+):([^/}\s]+)/gm)]
    if (remote && clients.some(m=>Number(m[1])===pid && m[2]===packageName)) {
      check(clients.every(m=>Number(m[1])===pid),'AMBIGUOUS_BINDING')
      result.add(Number(remote[1]))
    }
  }
  return [...result].sort((a,b)=>a-b)
}

export function same(before, after) {
  check(before.length && JSON.stringify(before)===JSON.stringify(after),'PROCESS_CHANGED')
}

export async function snapshot(identify, dump) {
  const before = await identify()
  check(before.length && new Set(before.map(p=>p.pid)).size===before.length,'INCOMPLETE')
  const samples=[]
  for (const p of before) {
    const from=Date.now()
    const kib=pss(await dump(p.pid))
    samples.push({...p,from,until:Date.now(),kib})
  }
  same(before,await identify())
  return {samples,total:samples.reduce((s,p)=>s+p.kib,0)/1024}
}

// linux.process_stats emits a single scan timestamp. TTL = poll interval,
// so unchanged counters must also be emitted on every poll.
export function rss(rows,pids,t0,t6) {
  const polls = new Map(), lifetimes = new Map()
  const start=BigInt(t0), baseline=start-2000000000n, end=BigInt(t6)+2000000000n
  for (const {ts,pid,upid,bytes} of rows) {
    const t=BigInt(ts)
    if (t<baseline || t>end) continue
    check(pids.includes(pid) && Number.isSafeInteger(upid) && Number.isFinite(bytes) && bytes>=0,'BAD_RSS')
    check(!lifetimes.has(pid) || lifetimes.get(pid)===upid,'PROCESS_CHANGED')
    lifetimes.set(pid,upid)
    if (!polls.has(t)) polls.set(t,new Map())
    const poll=polls.get(t)
    check(!poll.has(pid),'DUPLICATE_POLL')
    poll.set(pid,bytes)
  }
  let prior=baseline
  const idle=[], active=[]
  for (const t of [...polls.keys()].sort((a,b)=>Number(a-b))) {
    const poll=polls.get(t)
    check(t-prior<=300000000n && poll.size===pids.length,'POLL_GAP')
    prior=t
    const sum=[...poll.values()].reduce((a,b)=>a+b,0)/1048576
    ;(t<start?idle:active).push(sum)
  }
  check(end-prior<=300000000n && idle.length>=9 && active.length>=9,'POLL_GAP')
  idle.sort((a,b)=>a-b)
  const mid=Math.floor(idle.length/2)
  const rssBaseline=idle.length%2?idle[mid]:(idle[mid]+idle[mid-1])/2
  const rssPeak=Math.max(...active)
  return {rssBaseline,rssPeak,rssDelta:rssPeak-rssBaseline}
}

export function parseCounters(csv) {
  const lines=csv.trim().split(/\r?\n/).map(s=>s.replaceAll('"',''))
  const header=lines.indexOf('ts,pid,upid,bytes')
  check(header>=0,'TRACE_FORMAT')
  return lines.slice(header+1).map(line=>{
    check(/^\d+,\d+,\d+,\d+(?:\.\d+)?$/.test(line),'TRACE_FORMAT')
    const [ts,pid,upid,bytes]=line.split(',')
    return {ts,pid:Number(pid),upid:Number(upid),bytes:Number(bytes)}
  })
}

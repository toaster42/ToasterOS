import { execFile } from 'node:child_process'
import { createConnection } from 'node:net'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { boundRenderers, check, packageName, parseCounters, rss, same, snapshot } from './memory.mjs'
import { watchdog, hex } from './driver.mjs'

function command(tool,args,input=null,timeout=30000) {
  return new Promise((resolve,reject)=>{
    const child=execFile(tool,args,{timeout,maxBuffer:32*1024*1024,windowsHide:true},(err,out)=>{
      if (err) reject(new Error(err.killed?'WATCHDOG':'TOOL_ERROR'))
      else resolve(out.trim())
    })
    child.stdin.on('error',()=>reject(new Error('TOOL_ERROR')))
    child.stdin.end(input)
  })
}

export function bridge(profile) {
  const call=(...args)=>command('adb',['-s',profile.serial,...args])
  call.input=(input,...args)=>command('adb',['-s',profile.serial,...args],input)
  return call
}

async function processes(adb) {
  const ps=await adb('shell','ps','-A','-o','PID,NAME')
  return ps.split(/\r?\n/).map(line=>line.trim().split(/\s+/))
    .filter(([,name])=>name===packageName || name?.startsWith(packageName+':'))
    .map(([pid])=>Number(pid)).sort((a,b)=>a-b)
}

async function stop(adb) {
  await adb('shell','am','force-stop',packageName)
  for(let i=0;i<20;i++) {
    if (!(await processes(adb)).length) return
    await wait(100)
  }
  throw new Error('PROCESS_CHANGED')
}

export async function launch(adb,nonce) {
  await stop(adb)
  const out=await adb('shell','am','start','-W','-n',packageName+'/.MainActivity','--es','nonce',nonce)
  check(!/Error|Exception|timeout/i.test(out),'LAUNCH_FAILED')
  const port=await adb('forward','tcp:0','localabstract:toasterbench')
  check(/^\d+$/.test(port),'FORWARD')
  return Number(port)
}

async function identities(adb,pid,native) {
  const own=await processes(adb)
  check(own.includes(pid),'PROCESS_CHANGED')
  const renderers=boundRenderers(await adb('shell','dumpsys','activity','services'),pid)
  check(native?!renderers.length:renderers.length>0,'NO_BINDING')
  const result=[]
  for(const id of [...own,...renderers]) {
    const stat=await adb('shell','cat','/proc/'+id+'/stat')
    const start=stat.slice(stat.lastIndexOf(')')+2).split(/\s+/)[19]
    check(stat.startsWith(id+' (') && /^\d+$/.test(start),'NO_LIFETIME')
    result.push({pid:id,start})
  }
  return result
}

const config='buffers { size_kb: 32768 fill_policy: RING_BUFFER } duration_ms: 180000 write_into_file: true '+
  'data_sources { config { name: "linux.process_stats" process_stats_config { '+
  'scan_all_processes_on_start: true proc_stats_poll_ms: 200 proc_stats_cache_ttl_ms: 200 } } }'

export function rpcDeadline(op,nextEvent) {
  // These calls reply once for the entire operation. Android still enforces
  // individual worker deadlines inside each two-job lifecycle trial.
  if (op==='init') return 180000
  if (op==='probe') return 150000
  if (op==='lifecycle') return 360000
  return /^t[1-6]$/.test(nextEvent) ? 15000 : 30000
}
const reasons=new Set(['TIMEOUT','INVALID','MODEL_LOST','UNSUPPORTED','STALE_STATE','BAD_MODEL','RENDERER_LOST'])
export async function device(profile,dir,adb=bridge(profile)) {
  const nonce=hex()
  const port=await launch(adb,nonce)
  const socket=createConnection({port,host:'127.0.0.1'})
  const lines=createInterface({input:socket,crlfDelay:Infinity})[Symbol.asyncIterator]()
  const closeSocket=async()=>{
    socket.destroy()
    try { await adb('forward','--remove','tcp:'+port) } finally { await stop(adb) }
  }
  try { await watchdog(once(socket,'connect')) } catch (e) {await closeSocket(); throw e}
  // Use a unique detached session, never signal an unrelated perfetto process.
  let trace, pinned
  const identify=async r=>{
    const ids=await identities(adb,d.pid,r.runtimeId==='native')
    if (pinned) same(pinned,ids)
    pinned=ids
    return ids
  }
  const finishTrace=async r=>{
    const {key,remote,file}=trace
    trace=null
    await adb('shell','perfetto','--attach='+key,'--stop')
    await adb('pull',remote,join(dir,file))
    r.traceRef=file
    await adb('shell','rm','-f',remote)
  }
  const d={
    wait,
    async rpc(op,args,update) {
      socket.write(JSON.stringify({nonce,op,...args})+'\n')
      const queue=op==='run'?['t0','ready','t1','t2','t3','t4','t5','t6']:
        op==='steps'?['t1','t2','t3','t4','t5','t6']:[]
      while (true) {
        const ms=rpcDeadline(op,queue[0])
        const {done,value}=await watchdog(lines.next(),ms)
        check(!done && value.length<=16384,'DISCONNECTED')
        const response=JSON.parse(value)
        if (response.ok===false) {
          update(response)
          throw new Error(reasons.has(response.reasonCode)?response.reasonCode:'INVALID')
        }
        if (!response.event) {
          check(response.ok===true && !queue.length,'INVALID')
          return response
        }
        check(queue.shift()===response.event,'CLOCK')
        update(response)
      }
    },
    async sample(r,key) {
      const {total,samples}=await watchdog(snapshot(()=>identify(r),pid=>adb('shell','dumpsys','meminfo',String(pid))))
      r.samplesRef=r.attemptId+'.json'
      if (this.samples?.attemptId!==r.attemptId) this.samples={attemptId:r.attemptId}
      this.samples[key]=samples
      writeFileSync(join(dir,r.samplesRef),JSON.stringify(this.samples))
      return total
    },
    async startTrace(r) {
      await identify(r)
      const file=r.attemptId+'.perfetto-trace'
      const remote='/data/misc/perfetto-traces/'+file
      await adb.input(config,'shell','-T','perfetto','--txt','-c','-','--detach='+nonce,'-o',remote)
      trace={key:nonce,remote,file}
      await wait(500)
    },
    async stopTrace(r) {
      await finishTrace(r)
      const pids=(await identify(r)).map(x=>x.pid)
      const query="SELECT c.ts AS ts,p.pid AS pid,p.upid AS upid,c.value AS bytes FROM counter c "+
        "JOIN process_counter_track t ON t.id=c.track_id JOIN process p ON p.upid=t.upid "+
        "WHERE t.name='mem.rss' AND p.pid IN ("+pids.join(',')+") ORDER BY c.ts,p.pid"
      const csv=await command(profile.traceProcessor,['-Q',query,join(dir,r.traceRef)])
      const counters=parseCounters(csv)
      r.samplesRef=r.attemptId+'.json'
      writeFileSync(join(dir,r.samplesRef),JSON.stringify({identities:pinned,counters}))
      return rss(counters,pids,r.eventsNs.t0,r.eventsNs.t6)
    },
    async dispose(r) {
      const old = new Set(pinned?.map(x=>x.pid) ?? [])
      try {
        if(trace) await finishTrace(r)
        // Capture the old renderer after the timed workload, while the WebView is still alive.
        if(this.pid && !pinned) {
          old.add(this.pid)
          for(const id of boundRenderers(await adb('shell','dumpsys','activity','services'),this.pid)) old.add(id)
        }
      } finally {
        await closeSocket()
        for(let i=0;old.size && i<20;i++) {
          const ps=await adb('shell','ps','-A','-o','PID')
          const live=new Set(ps.split(/\s+/).map(Number))
          for(const id of old) if (!live.has(id)) old.delete(id)
          if (old.size) await wait(100)
        }
        check(old.size===0,'PROCESS_CHANGED')
      }
    }
  }
  return d
}

export async function nominal(adb) {
  for(let n=0;n<60;n++) {
    const result=await adb('shell','dumpsys','thermalservice')
    const value=result.match(/Thermal Status:\s*(\d+)/i)?.[1]
    check(value,'THERMAL_UNKNOWN')
    if (value==='0') return
    await wait(5000)
  }
  throw new Error('THERMAL_BUSY')
}

export async function identity(adb,profile) {
  check(await adb('get-state')==='device','NO_DEVICE')
  check(await adb('shell','getprop','ro.product.cpu.abi')==='arm64-v8a' &&
    await adb('shell','getprop','ro.kernel.qemu')!=='1' &&
    await adb('shell','getprop','ro.boot.qemu')!=='1','UNSUPPORTED')
  const apk=(await adb('shell','pm','path',packageName)).replace(/^package:/,'')
  check(/^\/data\/app\/[a-zA-Z0-9._~+=/-]+\.apk$/.test(apk),'APK_PATH')
  const apkSha256=(await adb('shell','sha256sum',apk)).split(/\s/)[0]
  check(/^[a-f0-9]{64}$/.test(apkSha256),'APK_HASH')
  const ramKiB=Number((await adb('shell','cat','/proc/meminfo')).match(/MemTotal:\s*(\d+)/)?.[1])
  const webView=(await adb('shell','dumpsys','webviewupdate')).match(/Current WebView package.*?:\s*\(([^)]+)\)/)?.[1]
  check(ramKiB && webView,'DEVICE_INFO')
  return {build:await adb('shell','getprop','ro.build.fingerprint'),ramKiB,webView,apkSha256,
    adbVersion:(await adb('version')).split('\n')[0].trim(),nodeVersion:process.version,
    modelSha256:profile.modelSha256,fixture:'workspace-v1'}
}

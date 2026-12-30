"use strict";
const { spawn } = require("node:child_process");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const MAX_INPUT = 6 * 1024 * 1024;
const MAX_OUTPUT = 8 * 1024;
const CHILD_RSS = 150 * 1024 * 1024;
const PARENT_RSS = 270 * 1024 * 1024;

function isSafeRaster(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 30 || bytes.length > MAX_OUTPUT ||
      bytes.toString("ascii",0,4) !== "RIFF" || bytes.readUInt32LE(4) !== bytes.length - 8 ||
      bytes.toString("ascii",8,12) !== "WEBP") return false;
  let offset=12, frame, canvas;
  while (offset + 8 <= bytes.length) {
    const tag=bytes.toString("ascii",offset,offset+4), n=bytes.readUInt32LE(offset+4);
    const start=offset+8, end=start+n+(n%2);
    if(end>bytes.length) return false;
    if(tag==="VP8X" && offset===12 && n===10 && (bytes[start]&~0x10)===0) {
      canvas=[bytes.readUIntLE(start+4,3)+1,bytes.readUIntLE(start+7,3)+1];
    } else if(tag==="ALPH" && canvas && !frame) {
      // Optional alpha for one static frame.
    } else if(tag==="VP8L" && !frame && n>=5 && bytes[start]===0x2f) {
      const d=bytes.readUInt32LE(start+1);frame=[(d&0x3fff)+1,((d>>>14)&0x3fff)+1];
    } else if(tag==="VP8 " && !frame && n>=10 && bytes.toString("hex",start+3,start+6)==="9d012a") {
      frame=[bytes.readUInt16LE(start+6)&0x3fff,bytes.readUInt16LE(start+8)&0x3fff];
    } else return false;
    offset=end;
  }
  return offset===bytes.length && !!frame && frame[0]>0 && frame[0]<=160 && frame[1]>0 && frame[1]<=240 &&
    (!canvas || (frame[0]===canvas[0] && frame[1]===canvas[1]));
}

// A reaped child can disappear from /proc before libuv delivers its exit
// event. A dead or zombie process cannot consume more RSS; let close settle
// normally. A live process without readable RSS remains a hard failure.
function inspectChildRss(readStatus, isAlive, limit=CHILD_RSS, readStatm) {
  let status;
  try { status=readStatus(); }
  catch (error) {
    if(error?.code==="ENOENT" && !isAlive()) return "exited";
    return "rss-unavailable";
  }
  if(/^State:\s+[ZX]\b/m.test(status)) return "exited";
  const match=/^VmRSS:\s+(\d+)\s+kB$/m.exec(status);
  if(!match) {
    // During exec/exit the proc status record can briefly lack VmRSS even
    // before the task state becomes zombie. Accept only an independently
    // measured zero resident-page sample, and keep the next poll scheduled.
    // A missing or nonzero fallback is still a hard failure.
    try {
      const fields=readStatm?.().trim().split(/\s+/);
      if(fields?.length===7 && fields.every(value=>/^\d+$/.test(value)) && Number(fields[1])===0) return "ok";
    } catch { /* Fail closed below. */ }
    return "rss-unavailable";
  }
  return Number(match[1])*1024>limit ? "rss-limit" : "ok";
}
let busy=false;
async function renderOwnerPageOne(pdf, { signal, onDiagnostic, raster = false } = {}) {
  const diagnose=reason=>{try {onDiagnostic?.(reason);} catch { /* nonessential */ }};
  if (busy || process.platform !== "linux" || !Buffer.isBuffer(pdf) ||
      pdf.length < 8 || pdf.length > MAX_INPUT || signal?.aborted ||
      process.memoryUsage().rss > PARENT_RSS) { diagnose("admission"); return null; }
  busy=true;
  try {
    return await new Promise(resolve=>{
      const worker=path.join(__dirname,"ownerPageOneWorker.mjs");
      const modules=path.resolve(__dirname,"../../node_modules");
      const pkg=path.resolve(__dirname,"../../package.json");
      // A new Linux process, no app secrets in environment, no writable files,
      // native dependencies confined by CPU, timeout, and RSS monitoring.
      // V8 explicit WASM bounds checks avoid Node 22 Undici reserving a large
      // trap-handler virtual region under the same RLIMIT_AS.
      const child=spawn("/usr/bin/prlimit", ["--as=4294967296","--cpu=5","--core=0","--nofile=64","--fsize=0",
        "--",process.execPath,"--max-old-space-size=72","--max-semi-space-size=4","--disable-wasm-trap-handler","--permission","--allow-addons",
        "--allow-fs-read="+worker,"--allow-fs-read="+modules,"--allow-fs-read="+pkg,worker,raster ? "raster" : "pdf"],
        { cwd:"/", env:{PATH:"/usr/bin:/bin",LANG:"C.UTF-8",HOME:"/nonexistent"}, stdio:["pipe","pipe","ignore"] });
      const chunks=[];
      let size=0, failed=false, timer, monitor;
      const kill=reason=>{if(!failed) diagnose(reason);failed=true;child.kill("SIGKILL");};
      const abort=()=>kill("aborted");
      signal?.addEventListener("abort",abort,{once:true});
      timer=setTimeout(()=>kill("timeout"),6500);
      monitor=setInterval(()=>{
        if(!child.pid) return;
        if(child.exitCode!==null || child.signalCode!==null) {clearInterval(monitor);return;}
        const result=inspectChildRss(()=>readFileSync("/proc/"+child.pid+"/status","utf8"),()=>{
          try {process.kill(child.pid,0);return true;}
          catch(error) {return error?.code!=="ESRCH";}
        },CHILD_RSS,()=>readFileSync("/proc/"+child.pid+"/statm","utf8"));
        if(result==="exited") clearInterval(monitor);
        else if(result!=="ok") kill(result);
      },50);
      const cleanup=()=>{clearTimeout(timer);clearInterval(monitor);signal?.removeEventListener("abort",abort);};
      child.on("exit",()=>clearInterval(monitor));
      child.on("error",()=>{diagnose("spawn-error");failed=true;cleanup();resolve(null);});
      child.stdout.on("data",chunk=>{
        size+=chunk.length;
        if(size>MAX_OUTPUT) kill("output-limit");else chunks.push(chunk);
      });
      child.stdin.on("error",()=>{diagnose("input-error");failed=true;});
      child.on("close",code=>{
        cleanup();
        const image=!failed && !signal?.aborted && code===0 ? Buffer.concat(chunks,size) : null;
        if(!failed && !signal?.aborted && (!image || !isSafeRaster(image))) diagnose(code===0?"invalid-output":"child-exit");
        resolve(image && isSafeRaster(image) ? image : null);
      });
      if(signal?.aborted) kill("aborted"); else child.stdin.end(pdf);
    });
  } catch { diagnose("unexpected");return null; } finally {busy=false;}
}
module.exports={MAX_INPUT,MAX_OUTPUT,isSafeRaster,renderOwnerPageOne,inspectChildRss};

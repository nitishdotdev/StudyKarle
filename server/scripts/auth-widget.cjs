'use strict';
// Human-operated browser on the actual StudyKarle origin. The private loopback
// receiver forwards only fresh responses from this widget to auth-canary.cjs.
// No browser automation, account credentials, cookies, or production endpoint.
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {randomBytes} = require('node:crypto');
const ORIGIN = 'https://www.studykarle.me';
const MAX_BODY = 8192;

function createReceiver({nonce, actions, onResponse, onComplete}) {
  let index = 0, busy = false;
  const route = '/verify/' + nonce;
  const server = http.createServer(async (req,res) => {
    const reply = (status, data) => {
      if(res.destroyed || res.writableEnded) return;
      res.writeHead(status, {'Content-Type':'application/json','Cache-Control':'no-store','Connection':'close'});
      res.end(JSON.stringify(data));
    };
    if(req.headers.host !== `127.0.0.1:${server.address().port}` || req.headers.origin !== ORIGIN || req.url !== route) {
      req.resume(); return reply(403,{ok:false});
    }
    res.setHeader('Access-Control-Allow-Origin',ORIGIN);
    res.setHeader('Vary','Origin');
    if(req.method === 'OPTIONS') {
      if(req.headers['access-control-request-method'] !== 'POST') return reply(405,{ok:false});
      res.setHeader('Access-Control-Allow-Methods','POST');
      res.setHeader('Access-Control-Allow-Headers','Content-Type');
      if(req.headers['access-control-request-private-network'] === 'true') res.setHeader('Access-Control-Allow-Private-Network','true');
      res.writeHead(204, {'Cache-Control':'no-store','Connection':'close'}); return res.end();
    }
    if(req.method !== 'POST' || req.headers['content-type'] !== 'application/json') {req.resume(); return reply(415,{ok:false});}
    if(busy || index >= actions.length) {req.resume(); return reply(409,{ok:false});}
    busy = true;
    try {
      let size = 0; const chunks = [];
      for await(const chunk of req) {
        size += chunk.length;
        if(size > MAX_BODY) {reply(413,{ok:false}); return;}
        chunks.push(chunk);
      }
      let data;
      try {data=JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {return reply(400,{ok:false});}
      if(!data || data.index !== index || data.action !== actions[index] || typeof data.response !== 'string' || !data.response.trim() || data.response.length > 2048 || /[\r\n]/.test(data.response)) return reply(400,{ok:false});
      await onResponse(data.response);
      index++;
      reply(200,{ok:true,next:index});
      if(index === actions.length) onComplete();
    } catch {reply(500,{ok:false});}
    finally {busy=false;}
  });
  server.requestTimeout=15000;
  server.headersTimeout=5000;
  server.keepAliveTimeout=1000;
  return server;
}

function browserOperator(config) {
  if(location.origin !== config.origin) throw new Error('Use the canonical StudyKarle login page.');
  if(document.getElementById('sk-operator-canary')) throw new Error('Reload before starting another qualification.');
  const panel=document.createElement('section'); panel.id='sk-operator-canary';
  Object.assign(panel.style,{position:'fixed',inset:'12px',zIndex:'2147483647',background:'white',color:'#111',padding:'24px',overflow:'auto',fontFamily:'sans-serif'});
  const title=document.createElement('h2'); title.textContent='StudyKarle — genuine operator qualification';
  const status=document.createElement('p'); status.setAttribute('role','status'); status.textContent='Loading verification widget…';
  const box=document.createElement('div'); const next=document.createElement('button'); next.type='button'; next.textContent='Start verification'; next.disabled=true;
  panel.append(title,status,box,next); document.body.append(panel);
  let index=0, widget=null, rendered=false, failed=false, timer;
  function stop(message) {failed=true; next.disabled=true; clearTimeout(timer); status.textContent=message;}
  function initialized() {
    if(rendered || failed) return;
    if(typeof window.turnstile?.render !== 'function') return stop('FAIL — widget API unavailable.');
    rendered=true; clearTimeout(timer); next.disabled=false; status.textContent='Ready. Complete each genuine verification when prompted.';
  }
  next.onclick=()=>{
    if(failed || index>=config.actions.length) return;
    next.disabled=true;
    if(widget!==null) {window.turnstile.remove(widget);widget=null;}
    const current=index, action=config.actions[current];
    status.textContent=`Verification ${current+1}/${config.actions.length}: ${action}`;
    try {
      widget=window.turnstile.render(box,{sitekey:config.site,action,retry:'never',
        callback:async response=>{
          if(failed || index!==current) return;
          try {
            const result=await fetch(config.endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({index:current,action,response}),credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});
            const body=await result.json();
            if(!result.ok || body.ok!==true || body.next!==current+1) return stop('FAIL — private verifier rejected the submission. Stop and inspect the operator terminal.');
            index=body.next;
            if(index===config.actions.length) {status.textContent='Browser submissions complete. Wait for server-side expiry and signature checks in the terminal.';return;}
            status.textContent=`Submitted ${index}/${config.actions.length}. Continue when ready.`; next.textContent='Next verification';next.disabled=false;
          } catch {stop('FAIL — private verifier unavailable or browser local-network permission denied. Do not disable browser security.');}
        },'error-callback':code=>{stop('FAIL — Turnstile error '+String(code));return true;},
        'unsupported-callback':()=>stop('FAIL — unsupported browser.'), 'timeout-callback':()=>stop('FAIL — interactive verification timed out.')});
    } catch {stop('FAIL — widget rendering failed.');}
  };
  if(typeof window.turnstile?.render==='function') return initialized();
  if(document.querySelector('script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]')) return stop('FAIL — an existing widget script is still initializing. Reload the login page and try again.');
  const callbackName='skOperatorReady_'+config.callbackId;
  window[callbackName]=initialized;
  const script=document.createElement('script');
  script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload='+callbackName;
  script.onerror=()=>stop('FAIL — widget script could not load.');
  timer=setTimeout(()=>stop('FAIL — widget initialization timed out.'),30000);
  document.head.append(script);
}

function makeBrowserScript(config) {
  return `(${browserOperator.toString()})(${JSON.stringify(config)});\n`;
}

async function run() {
  const {actions,requirePass} = require('./auth-release.cjs');
  const site=process.env.TURNSTILE_SITE_KEY;
  requirePass(site && !process.env.CI && !process.stdout.isTTY && fs.fstatSync(1).isFIFO());
  const sequence=['auth_login',...actions,'auth_login','auth_login'];
  const nonce=randomBytes(32).toString('hex');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sk-operator-'));
  fs.chmodSync(dir,0o700);
  const file=path.join(dir,'browser-check.js');
  let timer, finished=false;
  function finish(ok,message) {
    if(finished) return; finished=true;
    clearTimeout(timer);
    try {fs.rmSync(dir,{recursive:true,force:true});} catch {}
    server.close(); server.closeIdleConnections();
    if(message) console.error(message);
    if(!ok) {server.closeAllConnections();process.exitCode=1;}
  }
  const server=createReceiver({nonce,actions:sequence,onResponse:response=>new Promise((resolve,reject)=>process.stdout.write(response+'\n',error=>error?reject(error):resolve())),onComplete:()=>finish(true,'All browser responses submitted; server-side qualification is still required.')});
  process.stdout.on('error',()=>finish(false,'Operator verifier disconnected.'));
  process.on('SIGTERM',()=>finish(false,'Operator browser check stopped.'));
  process.on('SIGINT',()=>finish(false,'Operator browser check stopped.'));
  server.on('error',()=>finish(false,'Private verifier failed to start.'));
  server.listen(0,'127.0.0.1',()=>{
    try {
      const endpoint=`http://127.0.0.1:${server.address().port}/verify/${nonce}`;
      fs.writeFileSync(file,makeBrowserScript({origin:ORIGIN,site,actions:sequence,endpoint,callbackId:randomBytes(8).toString('hex')}),{mode:0o600,flag:'wx'});
      process.stdout.write(JSON.stringify({site,origin:ORIGIN})+'\n');
      console.error('Open a fresh normal-browser tab at '+ORIGIN+'/login. Review the temporary script and run it in a local DevTools Snippet on that tab.');
      console.error('Private operator script: '+file+' (do not share it). Complete each genuine widget; no tokens or account credentials are displayed.');
      timer=setTimeout(()=>finish(false,'Operator browser qualification timed out.'),1200000);
    } catch {finish(false,'Could not initialize private operator browser check.');}
  });
}
module.exports={createReceiver,makeBrowserScript,ORIGIN};
if(require.main===module) run().catch(()=>{console.error('Operator browser check stopped.');process.exitCode=1;});

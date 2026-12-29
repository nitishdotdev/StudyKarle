'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const vm=require('node:vm');
const {createReceiver,makeBrowserScript,ORIGIN}=require('../scripts/auth-widget.cjs');

test('private operator receiver rejects wrong origin, nonce, sequence and replay',async t=>{
  const nonce='fixture-local-nonce';
  const accepted=[]; let completed=0;
  const server=createReceiver({nonce,actions:['auth_login','auth_signup'],onResponse:v=>accepted.push(v),onComplete:()=>completed++});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections()}));
  const port=server.address().port;
  async function request(body,{origin=ORIGIN,route='/verify/'+nonce,method='POST',headers={}}={}) {
    const raw=JSON.stringify(body);
    return new Promise((resolve,reject)=>{
      const req=http.request({hostname:'127.0.0.1',port,path:route,method,headers:{Origin:origin,'Content-Type':'application/json','Content-Length':Buffer.byteLength(raw),...headers}},res=>{
        const chunks=[];res.on('data',v=>chunks.push(v));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString()}));
      }); req.on('error',reject);req.end(raw);
    });
  }
  const first={index:0,action:'auth_login',response:'synthetic-one'};
  assert.equal((await request(first,{origin:'https://example.com'})).status,403);
  assert.equal((await request(first,{route:'/verify/wrong'})).status,403);
  assert.equal((await request(first,{headers:{Host:'example.com'}})).status,403);
  assert.equal((await request({...first,index:1})).status,400);
  assert.equal((await request({...first,action:'auth_signup'})).status,400);
  assert.equal((await request({...first,response:'x'.repeat(2049)})).status,400);
  assert.equal((await request({...first,response:'x\ny'})).status,400);
  assert.equal((await request(first,{headers:{'Content-Type':'text/plain'}})).status,415);
  const preflight=await request({}, {method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST','Access-Control-Request-Private-Network':'true'}});
  assert.equal(preflight.status,204);assert.equal(preflight.headers['access-control-allow-origin'],ORIGIN);
  assert.equal(preflight.headers['access-control-allow-private-network'],'true');
  assert.deepEqual(accepted,[]);
  const ok=await request(first);assert.equal(ok.status,200);assert.deepEqual(JSON.parse(ok.body),{ok:true,next:1});
  assert.equal((await request(first)).status,400);
  assert.equal((await request({index:1,action:'auth_signup',response:'synthetic-two'})).status,200);
  assert.equal((await request({index:1,action:'auth_signup',response:'synthetic-two'})).status,409);
  assert.deepEqual(accepted,['synthetic-one','synthetic-two']);assert.equal(completed,1);
});

test('browser snippet is valid JavaScript and rejects unrelated origins',()=>{
  const snippet=makeBrowserScript({origin:ORIGIN,site:'synthetic',actions:['auth_login'],endpoint:'http://127.0.0.1:1/verify/synthetic',callbackId:'fixture'});
  const compiled=new vm.Script(snippet);
  assert.throws(()=>compiled.runInNewContext({location:{origin:'https://example.com'}}),/canonical StudyKarle/);
  assert.doesNotMatch(snippet,/document\.cookie|localStorage|sessionStorage|console\.log/);
});

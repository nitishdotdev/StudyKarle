const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const origin = "https://www.studykarle.me";
const rows = [
 ["catalog","/explore"],
 ["year2","/explore/f/1v9GjQnJAO9pxnT7vIA53u4iqxpzhp_oc/year-2"],
 ["sem2","/explore/f/1JQ6t2kwySe4a0qv8evcWhdvrvG5s_97T/sem-2-chemistry-group"],
 ["sem3","/explore/f/1FIE4q0FyuWEYCpy0VKliahvgMyCYDrim/sem-3"],
 ["maths1","/explore/f/18FKz2dsC50Lq0L18oH0Vq_9kgxLZK4tU/maths-1"],
 ["python","/explore/f/18yYQVCZELq0rpBS-Q8tSyyaQ9qKqq6Eb/python"],
 ["search","/explore/search?q=python"],
 ["login","/login"],
];
const ua="Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const pages=new Set(rows.map(([,p])=>new URL(p,origin).pathname));
const publicApi=p=>p==="/api/public/library"||p==="/api/public/library/search"||/^\/api\/public\/library\/(?:nodes|files)\/[A-Za-z0-9_-]+(?:\/thumbnail)?$/.test(p);
const staticAsset=p=>p.startsWith("/assets/")||p==="/resource-app.js"||/^\/[A-Za-z0-9._/-]+\.(svg|webp|png|ico|woff2)$/.test(p);
const access=(u)=>u.origin===origin&&(pages.has(u.pathname)||staticAsset(u.pathname)||publicApi(u.pathname));
async function routePair(browser, profile, name, path) {
 const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:3,userAgent:ua,isMobile:true,hasTouch:true,locale:"en-IN",serviceWorkers:"block"});
 try {

  await context.addInitScript(()=>{
    window.__routeLab={lcp:null,cls:0,tasks:[]};
    let start=0,last=0,sum=0;
    new PerformanceObserver(e=>{for(const x of e.getEntries())window.__routeLab.lcp=x.startTime;}).observe({type:"largest-contentful-paint",buffered:true});
    new PerformanceObserver(e=>{for(const x of e.getEntries()){if(x.hadRecentInput)continue;
      if(!start||x.startTime-last>1000||x.startTime-start>5000){start=x.startTime;sum=0;}
      last=x.startTime;sum+=x.value;window.__routeLab.cls=Math.max(window.__routeLab.cls,sum);
    }}).observe({type:"layout-shift",buffered:true});
    if(PerformanceObserver.supportedEntryTypes.includes("longtask"))new PerformanceObserver(e=>{for(const x of e.getEntries())window.__routeLab.tasks.push([x.startTime,x.duration]);}).observe({type:"longtask",buffered:true});
  });
  const p=await context.newPage(), cd=await context.newCDPSession(p);
  await cd.send("Network.enable");
  // CDP intercepts all unsafe network requests without Playwright routing's
  // deliberate browser-cache disabling. Only the explicit GET allowlist passes.
  let cacheEvents=0, networkRequests=0, completed=-1;
  cd.on("Network.requestServedFromCache",()=>{cacheEvents++;});
  cd.on("Network.requestWillBeSent",({request})=>{if(access(new URL(request.url))&&request.method==="GET")networkRequests++;});
  cd.on("Network.loadingFinished",()=>{completed=Date.now();});
  cd.on("Fetch.requestPaused",async ({request,requestId})=>{
    try{
      const u=new URL(request.url);
      if(request.method==="GET"&&u.origin===origin&&u.pathname==="/api/auth/me"){
        const body=Buffer.from(JSON.stringify({success:false,message:"Authentication required"})).toString("base64");
        return await cd.send("Fetch.fulfillRequest",{requestId,responseCode:401,responseHeaders:[{name:"Content-Type",value:"application/json"}],body});
      }
      if(request.method!=="GET"||!access(u))return await cd.send("Fetch.failRequest",{requestId,errorReason:"BlockedByClient"});
      const headers=Object.entries(request.headers).filter(([k])=>!["cookie","authorization","cache-control","pragma"].includes(k.toLowerCase()))
        .map(([name,value])=>({name,value:String(value)}));
      return await cd.send("Fetch.continueRequest",{requestId,headers});
    }catch(e){if(!p.isClosed())throw e;}
  });
  await cd.send("Fetch.enable",{patterns:[{urlPattern:"*",requestStage:"Request"}]});
  await cd.send("Network.setCacheDisabled",{cacheDisabled:false});
  await cd.send("Emulation.setCPUThrottlingRate",{rate:4});
  if(profile==="slow")await cd.send("Network.emulateNetworkConditions",{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:93750,connectionType:"cellular3g"});
  for(const mode of ["cold","same_context_repeat"]){
    const req=[],err=[];
    const onReq=q=>{const u=new URL(q.url());if(access(u)&&q.method()==="GET")req.push(q.resourceType());};
    const onRes=a=>{const u=new URL(a.url());if(access(u)&&a.status()>=400)err.push([a.request().resourceType(),a.status()]);};
    const cacheBefore=cacheEvents, netBefore=networkRequests;
    p.on("request",onReq);p.on("response",onRes);
    try {
      const expectedFont = name==="catalog" ? "/fonts/material-symbols-catalog-v1.woff2" : "/fonts/material-symbols-outlined.woff2";
      const res=await p.goto(origin+path,{waitUntil:"load",timeout:45000});
      assert.equal(res?.status(),200);
      if(name==="login")await p.getByRole("button",{name:"Show password",exact:true}).waitFor({timeout:12000});
      else await p.getByRole("heading",{level:1}).first().waitFor({timeout:16000});
      if(name==="search"){await p.getByRole("button",{name:"Search",exact:true}).waitFor();await p.waitForFunction(()=>!document.body.innerText.includes("Searching…"));}
      await p.waitForFunction((expected)=>performance.getEntriesByType("resource").some(e=>
        new URL(e.name).pathname===expected && e.responseEnd>0),expectedFont,{timeout:25000});
      await p.evaluate(()=>document.fonts.ready);
      const deadline=Date.now()+12000;
      do {await p.waitForTimeout(250);} while(Date.now()-completed<1200 && Date.now()<deadline);
      const stableNetwork = Date.now()-completed>=1200;
      const result=await p.evaluate(()=>{
        const n=performance.getEntriesByType("navigation")[0],rs=performance.getEntriesByType("resource").filter(x=>x.name.startsWith(location.origin+"/"));
        const f=performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null, end=performance.now();
        const lab=window.__routeLab, round=(v)=>v==null?null:Math.round(v);
        const blocking=f!=null&&PerformanceObserver.supportedEntryTypes.includes("longtask") ? lab.tasks.reduce((s,[a,d])=>s+Math.max(0,Math.min(a+d,end)-Math.max(a+50,f)),0):null;
        return { fcp:round(f), lcp:round(lab.lcp), ttfb:round(n.responseStart), settled:round(end),
          blockingMs:round(blocking), cls:lab.cls, bytes:n.transferSize+rs.reduce((a,b)=>a+b.transferSize,0),
          overflow:document.documentElement.scrollWidth-innerWidth,
          fonts:rs.filter(x=>x.name.endsWith(".woff2")).map(x=>({name:new URL(x.name).pathname,bytes:x.transferSize,encoded:x.encodedBodySize})),
          cachedResourceCount:rs.filter(x=>x.transferSize===0&&x.encodedBodySize>0).length,
          largest:rs.filter(x=>x.transferSize>0).sort((a,b)=>b.transferSize-a.transferSize).slice(0,3)
            .map(x=>[new URL(x.name).pathname,x.transferSize]) };
      });
      console.log(JSON.stringify({profile,name,mode,requests:req.length,networkRequests:networkRequests-netBefore,cacheEvents:cacheEvents-cacheBefore,stableNetwork,requestKinds:req.reduce((o,r)=>(o[r]=(o[r]||0)+1,o),{}),errors:err,...result}));
    } finally {p.off("request",onReq);p.off("response",onRes);}
  }
 } finally {await context.close();}
}
(async()=>{
  const b=await chromium.launch();
  try{
    console.log(JSON.stringify({protocol:"fresh context then same-context nav, warmth recorded only if browser reports cache hits", browser:b.version(),viewport:"390x844 DPR3",cpuRate:4,
      slow:{latencyMs:150,downloadBytesPerSecond:200000,uploadBytesPerSecond:93750},defaultNetwork:"runner egress, unshaped",auth:"no real sign-in, auth/me local 401, all writes/other origins blocked",blocking:"FCP through relevant font completion and network quiet, at most 12s trailing; not Lighthouse TBT"}));
    let missed=0;
    for(const profile of ["default","slow"])for(const [name,path] of rows){
      try{await routePair(b,profile,name,path);}catch(e){missed++;console.log(JSON.stringify({profile,name,invalidSample:e.name}));}
    }
    if(missed)process.exitCode=1;
  }finally{await b.close();}
})().catch(e=>{console.error(e.name);process.exitCode=1;});

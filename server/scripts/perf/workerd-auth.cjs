// Linux, Node 24. Run from server after npm ci and npm install --no-save wrangler@4.60.0
// Local workerd process CPU includes HTTP overhead. No account or real users involved.
const {readFileSync}=require('node:fs')
const {execFileSync}=require('node:child_process')
const {createRequire}=require('node:module')
const load=createRequire(require.resolve('wrangler'))
const {Miniflare}=load('miniflare')
const {buildSync}=load('esbuild')
const ticks=Number(execFileSync('getconf',['CLK_TCK']))
const cpu=()=>require('node:fs').readdirSync('/proc').filter(id=>/^\d+$/.test(id)).reduce((n,id)=>{
  const stat=readFileSync('/proc/'+id+'/stat','utf8').split(' ')
  return Number(stat[3])===process.pid && stat[1]==='(workerd)'?n+Number(stat[13])+Number(stat[14]):n
},0)
const script=buildSync({stdin:{contents:`
import bcrypt from 'bcryptjs'
export default {async fetch(req){
 const good=new URL(req.url).pathname==='/match'
 const ok=await bcrypt.compare(good?'fixture':'incorrect','$2a$10$aZqZszyQagbTZEUCfbjcIe3priIQYWw6XXOhQeZMpTVqhvy8y086m')
 return new Response(ok===good?'pass':'fail')
}}`,resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node',external:['node:*']}).outputFiles[0].text
async function run(){
 const mf=new Miniflare({modules:true,script,compatibilityDate:'2026-06-01',compatibilityFlags:['nodejs_compat']})
 try{
  for(const path of ['match','miss']){
   const check=async()=>{if(await (await mf.dispatchFetch('http://localhost/'+path)).text()!=='pass')throw Error('comparison failed')}
   await check()
   const start=cpu()
   for(let i=0;i<20;i++)await check()
   const elapsed=cpu()-start
   if(elapsed<=0)throw Error('workerd CPU counter unavailable')
   console.log(path,elapsed*1000/ticks/20,'local mean CPU ms/request')
  }
 }finally{await mf.dispose()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

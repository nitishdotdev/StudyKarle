'use strict';
// Run ONLY on a trusted operator workstation. No deployed endpoint or reusable bypass.
// Browser helper supplies one fresh genuine token per line through a private pipe.
const {createInterface} = require('node:readline');
const {sign} = require('node:crypto');
const {writeFileSync} = require('node:fs');
const {execFileSync} = require('node:child_process');
const {binding, actions, gate, requirePass} = require('./auth-release.cjs');
const {smoke} = require('./auth-smoke.cjs');
const {createTurnstileMiddleware, verifyWithCloudflare} = require('../src/middleware/turnstile');
async function qualify(env, tokens, provider = fetch, pause = ms=>new Promise(resolve=>setTimeout(resolve,ms)), checkSession = smoke) {
  const expected = binding(env,true);
  const host = 'www.studykarle.me';
  const passed = {};
  async function probe(action, token, status, hostname = host) {
    let response;
    const verify = createTurnstileMiddleware({
      verify:async (key,value,ip) => {
        response = await verifyWithCloudflare(key,value,ip,provider);
        return response;
      }, required:true,secretKey:env.TURNSTILE_SECRET_KEY,
      action,expectedHostnames:[hostname]});
    const observed = await new Promise(resolve => verify(
      {headers:{'cf-turnstile-response':token}},
      {status(code){return {json(){resolve(code);}};}}, () => resolve(204)));
    requirePass(observed === status);
    return response;
  }
  async function next() {
    const {value,done} = await tokens.next();
    requirePass(!done && value && value.length <= 2048);
    return value;
  }
  await probe('auth_login','',400); passed.missing=true;
  await probe('auth_login','not-a-token',403); passed.invalid=true;
  const stale = await next();
  const start = Date.now();
  for (const action of actions) {
    const token = await next();
    await probe(action,token,204); passed[action]=true;
    if (action === 'auth_login') {
      requirePass((await probe(action,token,403))['error-codes'].includes('timeout-or-duplicate')); passed.duplicate=true;
    }
  }
  const mismatch = await probe('auth_signup',await next(),403);
  requirePass(mismatch.success && mismatch.action === 'auth_login' && mismatch.hostname === host); passed.wrongAction=true;
  const wrong = await probe('auth_login',await next(),403,'other.invalid');
  requirePass(wrong.success && wrong.hostname === host && wrong.action === 'auth_login'); passed.wrongHost=true;
  await pause(Math.max(0,start+310000-Date.now()));
  requirePass((await probe('auth_login',stale,403))['error-codes'].includes('timeout-or-duplicate')); passed.expired=true;
  await checkSession(env);
  passed.entitlement=true; passed.resource=true;
  return {...expected,passed};
}
async function main(env) {
  const git = (...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
  requirePass(require('node:fs').fstatSync(0).isFIFO() && !env.CI && git('rev-parse','HEAD')===env.RENDER_GIT_COMMIT);
  requirePass(!git('status','--porcelain'));
  const lines = createInterface({input:process.stdin,terminal:false});
  const tokens = lines[Symbol.asyncIterator]();
  const source = JSON.parse((await tokens.next()).value);
  checkSource(source,env);
  const started = Date.now();
  const result = await qualify(env,tokens);
  requirePass(git('rev-parse','HEAD')===result.revision && !git('status','--porcelain'));
  // Human checks need a separate, explicit operator attestation for this revision.
  const review = JSON.parse(require('node:fs').readFileSync(env.AUTH_REVIEW_FILE,'utf8'));
  requirePass(review.revision === result.revision && review.config === result.config &&
    Number.isSafeInteger(review.at) && review.at <= Date.now() && Date.now()-review.at < 3600000);
  for (const check of ['password','oauth','otp','reset','rollback']) {
    requirePass(review[check] === true);
    result.passed[check]=true;
  }
  const raw = Buffer.from(JSON.stringify({...result,at:Math.min(started,review.at),schema:1,
    service:'srv-dcp0bl4s728c73akfsr0',previousBackend:review.previousBackend,
    previousWorker:review.previousWorker}));
  const bundle = {AUTH_RELEASE_EVIDENCE:raw.toString('base64'),
    AUTH_RELEASE_SIGNATURE:sign(null,raw,Buffer.from(env.AUTH_SIGNING_KEY,'base64')).toString('base64')};
  gate({...env,...bundle,AUTH_ACTIVATION:'enforce'},true);
  writeFileSync(env.AUTH_OUTPUT_FILE,JSON.stringify(bundle),{mode:0o600,flag:'wx'});
}
function checkSource(source,env) {
  requirePass(source.site === env.TURNSTILE_SITE_KEY && source.origin === 'https://www.studykarle.me');
}
module.exports = {qualify,checkSource};
if (require.main === module) main(process.env).catch(()=>{
  console.error('Canary failed. No activation authorized.'); process.exit(1);
});

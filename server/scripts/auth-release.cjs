'use strict';
// No web route, no raw evidence in logs. Only the offline operator holds the signing key.
const { createHash, createPublicKey, verify } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const hash = value => createHash('sha256').update(value).digest('hex');
const actions = ['auth_login','auth_request_otp','auth_resend_otp','auth_signup',
  'auth_forgot_password','auth_resend_password'];
const checks = [...actions,'missing','invalid','expired','duplicate','wrongAction','wrongHost',
  'password','oauth','otp','reset','entitlement','resource','rollback'];
function requirePass(value) {
  if (!value) throw Error('Authentication release blocked');
}
function binding(env, backend) {
  const revision = backend ? env.RENDER_GIT_COMMIT : env.GITHUB_SHA;
  const site = env.TURNSTILE_SITE_KEY;
  requirePass(/^[a-f0-9]{40}$/.test(revision || '') && site && site.trim() === site);
  requirePass(env.AUTH_CONFIG_VERSION && env.AUTH_CONFIG_VERSION.trim());
  const callback = 'https://www.studykarle.me/api/auth/google/callback';
  const hosts = 'studykarle.me,www.studykarle.me';
  if (backend) {
    requirePass(env.GOOGLE_OAUTH_REDIRECT_URI === callback && env.GOOGLE_OAUTH_CLIENT_ID);
    requirePass((env.TURNSTILE_ALLOWED_HOSTNAMES || hosts) === hosts);
    requirePass(env.TURNSTILE_SECRET_KEY?.trim());
  }
  return {revision, site, config: env.AUTH_CONFIG_VERSION, callback, hosts,
    ...(backend ? {secretHash: hash(env.TURNSTILE_SECRET_KEY.trim()),
      clientHash: hash(env.GOOGLE_OAUTH_CLIENT_ID)} : {})};
}
function gate(env, backend, now = Date.now(), restart = false) {
  requirePass(env.AUTH_ACTIVATION === 'enforce');
  const expected = binding(env, backend);
  const key = createPublicKey(Buffer.from(env.AUTH_RELEASE_PUBLIC_KEY, 'base64'));
  const raw = Buffer.from(env.AUTH_RELEASE_EVIDENCE, 'base64');
  requirePass(key.asymmetricKeyType === 'ed25519' &&
    verify(null, raw, key, Buffer.from(env.AUTH_RELEASE_SIGNATURE, 'base64')));
  const record = JSON.parse(raw);
  requirePass(record.schema === 1 && record.service === 'srv-dcp0bl4s728c73akfsr0');
  for (const [name,value] of Object.entries(expected)) requirePass(record[name] === value);
  requirePass(checks.every(name => record.passed?.[name] === true));
  requirePass(Number.isSafeInteger(record.at) && record.at <= now);
  // Render builds must qualify afresh. Restarting an unchanged qualified build must
  // not take login down when its original deployment window closes.
  requirePass(restart || now - record.at <= 3600000);
  requirePass(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(record.previousWorker || '') &&
    /^[0-9a-f]{40}$/.test(record.previousBackend || ''));
  return record;
}
// Application-only releases are individually pinned by the Render operator.
// Any activation state, including partial evidence, excludes this path.
function applicationOnly(env) {
  return env.AUTH_APPLICATION_REVISION !== undefined &&
    /^[a-f0-9]{40}$/.test(env.AUTH_APPLICATION_REVISION) &&
    env.AUTH_APPLICATION_REVISION === env.RENDER_GIT_COMMIT &&
    env.RENDER_SERVICE_ID === 'srv-dcp0bl4s728c73akfsr0' &&
    env.GOOGLE_OAUTH_REDIRECT_URI === 'https://www.studykarle.me/api/auth/google/callback' &&
    ['AUTH_ACTIVATION','AUTH_RELEASE_EVIDENCE','AUTH_RELEASE_SIGNATURE']
      .every(name => env[name] === undefined);
}
if (require.main === module) {
  const mode = process.argv[2];
  try {
    requirePass(['build','worker','restart'].includes(mode));
    if (mode === 'worker' || process.env.RENDER || process.env.RENDER_GIT_COMMIT) {
      if (mode !== 'worker' && applicationOnly(process.env)) process.exit(0);
      const record = gate(process.env, mode !== 'worker', Date.now(), mode === 'restart');
      if (mode === 'worker') {
        requirePass(process.env.GITHUB_REF === 'refs/heads/main');
        requirePass(process.env.AUTH_PREVIOUS_WORKER === record.previousWorker);
        requirePass(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim() === record.revision);
      }
    }
  } catch {
    console.error('Authentication release blocked. Check signed evidence, activation and revision.');
    process.exitCode = 1;
  }
}
module.exports = { applicationOnly, gate, binding, checks, actions, requirePass };

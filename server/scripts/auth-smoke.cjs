'use strict';
const {requirePass} = require('./auth-release.cjs');
const origin = 'https://www.studykarle.me';
async function smoke(env, request = fetch) {
  const {AUTH_TEST_SESSION:session, AUTH_TEST_USER_ID:user, AUTH_TEST_NODE_ID:file} = env;
  requirePass(user && /^[\w-]+$/.test(file || '') && /^[\w.-]+$/.test(session || ''));
  async function get(path) {
    const response = await request(origin + '/api' + path, {
      headers:{cookie:'studykarle_token=' + session}, redirect:'error',
      signal:AbortSignal.timeout(20000), cache:'no-store'
    });
    requirePass(response.status === 200 && /no-store/i.test(response.headers.get('cache-control')));
    const body = await response.json();
    requirePass(body.success === true && body.data);
    return body.data;
  }
  const me = async () => requirePass(String((await get('/auth/me')).id) === user);
  await me();
  requirePass((await get('/payments/access')).hasAccess === true);
  const {node} = await get('/drive/files/' + file);
  requirePass(String(node?.nodeId) === file && node.protected === true && node.canPreview === true);
  await me();
}
if (require.main === module) smoke(process.env).then(
  () => console.log('Authenticated session, entitlement and protected resource verified.'),
  () => { console.error('Authenticated smoke failed. Hold release and verify rollback.'); process.exitCode = 1; }
);
module.exports = {smoke};

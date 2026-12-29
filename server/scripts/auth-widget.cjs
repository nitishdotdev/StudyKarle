'use strict';
// Local human-operated browser only. Never print a challenge response to a terminal.
const {actions,requirePass} = require('./auth-release.cjs');
async function run() {
  const {TURNSTILE_SITE_KEY:site} = process.env;
  requirePass(site && !process.env.CI && !process.stdout.isTTY &&
    require('node:fs').fstatSync(1).isFIFO());
  const {chromium} = require('playwright');
  const browser = await chromium.launch({headless:false,env:{
    PATH:process.env.PATH,HOME:process.env.HOME,DISPLAY:process.env.DISPLAY,
    XAUTHORITY:process.env.XAUTHORITY
  }});
  try {
    const page = await browser.newPage();
    const origin = 'https://www.studykarle.me';
    await page.goto(origin+'/login');
    requirePass(new URL(page.url()).origin === origin);
    // Never change the public app. Render a single widget in this isolated tab.
    await page.addScriptTag({url:'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'});
    process.stdout.write(JSON.stringify({site,origin})+'\n');
    for (const action of ['auth_login',...actions,'auth_login','auth_login']) {
      const value = await page.evaluate(({site,action,origin})=>new Promise((resolve,reject)=>{
        if (location.origin !== origin) return reject();
        const box = document.createElement('div');
        document.body.replaceChildren(box);
        const timer = setTimeout(reject,120000);
        window.turnstile.ready(()=>{
          const id = window.turnstile.render(box,{sitekey:site,action,
            callback(token){ clearTimeout(timer); window.turnstile.remove(id); resolve(token); },
            'error-callback':()=>reject()
          });
        });
      }),{site,action,origin});
      requirePass(typeof value === 'string' && !/[\r\n]/.test(value));
      process.stdout.write(value+'\n');
    }
  } finally {await browser.close();}
}
run().catch(()=>{console.error('Operator widget check stopped.');process.exitCode=1;});

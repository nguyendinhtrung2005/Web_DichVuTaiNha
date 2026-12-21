import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ChromeCdp } from '../../qa/unified/browser-cdp.mjs';
import {resolveQaExecutable} from '../../scripts/qa-executable.mjs';

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const fail=code=>{throw Object.assign(Error(code),{code});};
const publicOrigins=new Set([3001,3002,3003,4000,4001,4002,4003,4004,4005,4006,4007,4401,4404,4405].flatMap(port=>['http://localhost:'+port,'http://127.0.0.1:'+port]));
export function readOnlyInspectionRequestAllowed({url,method}){
  const u=new URL(url);
  if(['GET','HEAD','OPTIONS'].includes(method))return true;
  return method==='POST'&&!u.search&&[
    'http://localhost:4000/api/v1/auth/login',
    'http://localhost:4000/api/v1/portal-auth/login',
    'http://localhost:3002/api/auth/login',
  ].includes(u.href);
}
export async function launchCompletionBrowser({privateRoot,environment,readOnly=false}){
  const chromePath=resolveQaExecutable('chrome');
  const profile=await fs.mkdtemp(path.join(privateRoot,'chrome-'));
  const child=spawn(chromePath,['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-sync','--disable-background-networking','--disable-component-update','--disable-extensions','--disable-crash-reporter','about:blank'],{env:environment,windowsHide:true,stdio:'ignore'});
  let spawnFailed=false;child.on('error',()=>{spawnFailed=true;});let cdp;
  const state={exceptions:0,consoleErrors:0,externalBlocked:0,businessMutationsBlocked:0,pages:0,interceptorFailed:false};
  const close=async()=>{if(cdp){await cdp.send('Browser.close').catch(()=>{});cdp.disconnect();}if(child.exitCode===null&&child.signalCode===null){const ended=new Promise(resolve=>child.once('exit',resolve));child.kill();await Promise.race([ended,pause(5000)]);}};
  try{
    let active;const deadline=Date.now()+20000;
    while(Date.now()<deadline){if(spawnFailed||child.exitCode!==null)fail('C_CHROME_START_FAILED');try{active=(await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).trim().split(/\r?\n/);break;}catch{await pause(100);}}
    if(!active||!/^\d+$/.test(active[0])||!active[1]?.startsWith('/devtools/browser/'))fail('C_CHROME_NOT_READY');
    const socket=new WebSocket('ws://127.0.0.1:'+active[0]+active[1]);
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('C_CHROME_SOCKET_TIMEOUT')),10000);socket.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true});socket.addEventListener('error',()=>{clearTimeout(timer);reject(Error('C_CHROME_SOCKET_FAILED'));},{once:true});});
    cdp=new ChromeCdp(socket);
    cdp.events.push((method,params,sessionId)=>{
      if(method==='Runtime.exceptionThrown')state.exceptions++;
      if(method==='Runtime.consoleAPICalled'&&params.type==='error')state.consoleErrors++;
      if(method==='Fetch.requestPaused'){
        let allowed=false;try{const u=new URL(params.request.url);allowed=publicOrigins.has(u.origin)||['data:','blob:'].includes(u.protocol);}catch{ /* Reject unparseable request URLs. */ }
        if(!allowed)state.externalBlocked++;
        if(allowed&&readOnly&&!readOnlyInspectionRequestAllowed(params.request)){allowed=false;state.businessMutationsBlocked++;}
        cdp.send(allowed?'Fetch.continueRequest':'Fetch.failRequest',{requestId:params.requestId,...(allowed?{}:{errorReason:'BlockedByClient'})},sessionId).catch(()=>{state.interceptorFailed=true;});
      }
    });
    const pages=new Map();
    const page=async name=>{
      if(pages.has(name))return pages.get(name);
      const raw=await cdp.newPage();await raw.send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]});
      await raw.send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
      const wrapped={...raw,
        async navigate(url){await raw.navigate(url);await raw.until('location.href==='+JSON.stringify(url)+'&&document.readyState==="complete"',20000);await pause(650);},
        async set(selector,value){
          const result=await raw.evaluate('((selector,value)=>{const e=document.querySelector(selector);if(!e||e.disabled)return false;const p=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,"value").set.call(e,value);e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));return e.value===value;})('+JSON.stringify(selector)+','+JSON.stringify(String(value))+')');
          if(!result)fail('C_BROWSER_FIELD_UNAVAILABLE');await pause(50);
        },
        async submit(){await raw.click('document.querySelector("form button[type=submit]")');},
        async request(method,url,body,{expected=200,headers={}}={}){
          const result=await raw.evaluate('(async(input)=>{const r=await fetch(input.url,{method:input.method,credentials:"include",redirect:"error",signal:AbortSignal.timeout(30000),headers:{"Content-Type":"application/json",...input.headers},...(input.body===undefined?{}:{body:JSON.stringify(input.body)})});let payload;try{payload=await r.json();}catch{payload=null;}return{status:r.status,body:payload};})('+JSON.stringify({method,url,body,headers})+')');
          if(!(Array.isArray(expected)?expected:[expected]).includes(result.status))throw Object.assign(Error('C_HTTP_EXPECTATION_FAILED'),{code:'C_HTTP_EXPECTATION_FAILED',http:{method,path:new URL(url).pathname,status:result.status,expected,serviceCode:result.body?.error?.code??null}});
          return{...result,data:result.body?.data??result.body};
        },
        async capture(name){
          if(await raw.evaluate('[...document.querySelectorAll("input[type=password]")].some(e=>e.getClientRects().length>0)'))fail('C_CREDENTIAL_FORM_SCREENSHOT_FORBIDDEN');
          await raw.screenshot(path.join(privateRoot,'logs',name+'.png'));
          const evidence=await raw.evaluate('({path:location.pathname,title:document.querySelector("h1")?.innerText??null,width:innerWidth,scrollWidth:document.documentElement.scrollWidth})');
          if(evidence.scrollWidth>evidence.width+1)fail('C_AUTHENTICATED_LAYOUT_OVERFLOW');return evidence;
        },
      };pages.set(name,wrapped);state.pages++;return wrapped;
    };
    await page('customer');await page('admin');await page('staffA');await page('staffB');
    return{page,state,close,pid:child.pid};
  }catch(error){await close();throw error;}
}

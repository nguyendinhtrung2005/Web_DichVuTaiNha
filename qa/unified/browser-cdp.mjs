// Chrome QA uses its own configured task profile and localhost CDP; never attaches to a user's browser.
import fs from 'node:fs/promises';
import {applyQaTaskEnvironment,qaTaskChildEnvironment} from './task-storage.mjs';
import {qaTaskPaths} from './frontend-config.mjs';
import {spawn,execFileSync} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
import {qaTaskRoot,qaBrowserStartupBlock,readFrontendResources} from './frontend-config.mjs';
const qa='E:/CleanHome_Unified_QA';
const read=async p=>JSON.parse((await fs.readFile(qa+'/'+p,'utf8')).replace(/^\uFEFF/,''));
function identity(pid){const command='Get-CimInstance Win32_Process -Filter "ProcessId='+Number(pid)+'" | Select-Object ProcessId,ExecutablePath,CommandLine,CreationDate | ConvertTo-Json -Compress';const value=execFileSync('powershell.exe',['-NoProfile','-Command',command],{windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();return value?createHash('sha256').update(value).digest('hex'):null;}
export class ChromeCdp {
 constructor(socket){this.socket=socket;this.sequence=0;this.pending=new Map();this.events=[];socket.addEventListener('message',e=>{const data=JSON.parse(e.data);if(data.id){const p=this.pending.get(data.id);if(!p)return;clearTimeout(p.timer);this.pending.delete(data.id);data.error?p.reject(Object.assign(Error('QA_CDP_METHOD_REJECTED'),{cdpMethod:p.method,cdpCode:Number.isInteger(data.error.code)?data.error.code:undefined})):p.resolve(data.result);}else for(const cb of this.events)cb(data.method,data.params,data.sessionId);});socket.addEventListener('close',()=>{for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(Error('QA_CDP_CLOSED'));}this.pending.clear();});}
 send(method,params={},sessionId){const id=++this.sequence;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(id);reject(Error('QA_CDP_TIMEOUT'));},30000);this.pending.set(id,{resolve,reject,timer,method});this.socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});}
 async page(targetId){const {sessionId}=await this.send('Target.attachToTarget',{targetId,flatten:true}),client=this;await this.send('Runtime.enable',{},sessionId);await this.send('Page.enable',{},sessionId);await this.send('Network.enable',{},sessionId);return{targetId,sessionId,send:(m,p={})=>client.send(m,p,sessionId),async evaluate(expression){const r=await client.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);if(r.exceptionDetails)throw Error('QA_BROWSER_EXPRESSION_FAILED');return r.result.value;},async until(expression,timeout=60000){const end=Date.now()+timeout;while(Date.now()<end){if(await this.evaluate(expression))return;await new Promise(r=>setTimeout(r,200));}throw Error('QA_BROWSER_WAIT_TIMEOUT');},async navigate(url){await client.send('Page.navigate',{url},sessionId);await this.until('document.readyState === "complete"');},async input(selector,value){await client.send('Page.bringToFront',{},sessionId);await this.evaluate('document.querySelector('+JSON.stringify(selector)+').focus()');await client.send('Input.insertText',{text:value},sessionId);},async click(expression){await client.send('Page.bringToFront',{},sessionId);const r=await this.evaluate('(()=>{const e='+expression+';if(!e||e.disabled)return null;const r=e.getBoundingClientRect();e.scrollIntoView({block:"center"});const s=e.getBoundingClientRect();return {x:s.x+s.width/2,y:s.y+s.height/2}})()');if(!r)throw Error('QA_BROWSER_CLICK_TARGET_UNAVAILABLE');await client.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...r},sessionId);await client.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...r},sessionId);},async screenshot(file){const result=await client.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},sessionId);await fs.writeFile(file,Buffer.from(result.data,'base64'));}};}
 async newPage(){
  const {browserContextId}=await this.send('Target.createBrowserContext');
  try{
   const {targetId}=await this.send('Target.createTarget',{url:'about:blank',browserContextId}),page=await this.page(targetId);let closed=false;
   page.close=async()=>{if(closed)return;await this.send('Target.disposeBrowserContext',{browserContextId});closed=true;};
   return page;
  }catch(error){await this.send('Target.disposeBrowserContext',{browserContextId}).catch(()=>{});throw error;}
 }
 disconnect(){this.socket.close();}
}
export function qaChromeConfiguration(settings,runId,inherited={}) {
 if(typeof runId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(runId))throw Error('QA_BROWSER_RUN_ID_INVALID');
 const paths=qaTaskPaths(settings),profile=paths.browser+'/'+runId;
 return {profile,executable:'C:/Program Files/Google/Chrome/Application/chrome.exe',env:{...qaTaskChildEnvironment(settings,inherited),CHROME_LOG_FILE:profile+'/chrome.log'},args:['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,'--disk-cache-dir='+profile+'/cache','--crash-dumps-dir='+profile+'/crash','--no-first-run','--no-default-browser-check','--disable-sync','--disable-background-networking','--disable-component-update','--disable-crash-reporter','--disable-breakpad','--disable-extensions','--window-size=1440,1000','about:blank']};
}
export async function launchQaChrome(){
 const settings=await read('config/settings.json'),baseline=await read('config/disk-baseline.json'),block=qaBrowserStartupBlock(await readFrontendResources(),baseline);if(block)throw Error(block);
 const paths=await applyQaTaskEnvironment(settings),storage=await fs.statfs(paths.root);if(storage.bavail*storage.bsize<2**30)throw Error('QA_TASK_STORAGE_LOW');
 const runId=randomUUID(),config=qaChromeConfiguration(settings,runId,process.env),{profile}=config;await fs.mkdir(profile,{recursive:false});
 const child=spawn(config.executable,config.args,{env:config.env,windowsHide:true,detached:true,stdio:'ignore'});
 await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});child.unref();
 const ownedIdentity=identity(child.pid);
 try{
  if(!ownedIdentity)throw Error('QA_BROWSER_IDENTITY_UNAVAILABLE');
  let active;
  for(let i=0;i<100;i++){try{active=(await fs.readFile(profile+'/DevToolsActivePort','utf8')).trim().split(/\r?\n/);break;}catch{}await new Promise(r=>setTimeout(r,100));}
  if(!active||!/^\d+$/.test(active[0])||!active[1]?.startsWith('/devtools/browser/'))throw Error('QA_CHROME_START_FAILED');
  const state={runId,pid:child.pid,identity:ownedIdentity,instanceId:settings.instanceId,profile,ws:'ws://127.0.0.1:'+active[0]+active[1]};
  await fs.writeFile(qa+'/config/browser-process.json',JSON.stringify(state,null,2));return await connectQaChrome();
 }catch(error){
  // On failed startup, stop only the exact browser created here; never a user's Chrome.
  if(ownedIdentity&&identity(child.pid)===ownedIdentity){try{execFileSync('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'pipe'});}catch{}}
  throw error;
 }
}
export async function connectQaChrome(){const state=await read('config/browser-process.json'),settings=await read('config/settings.json');if(state.instanceId!==settings.instanceId||identity(state.pid)!==state.identity||!(state.profile.startsWith(qaTaskRoot(settings)+'/browser/')&&/^[a-f0-9-]{36}$/.test(state.profile.slice((qaTaskRoot(settings)+'/browser/').length))))throw Error('QA_BROWSER_IDENTITY_MISMATCH');const active=(await fs.readFile(state.profile+'/DevToolsActivePort','utf8')).trim().split(/\r?\n/);if(state.ws!=='ws://127.0.0.1:'+active[0]+active[1])throw Error('QA_BROWSER_ENDPOINT_MISMATCH');const socket=new WebSocket(state.ws);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});return new ChromeCdp(socket);}
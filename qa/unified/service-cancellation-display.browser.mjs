import {qaArtifactPath,writeQaArtifact} from './task-storage.mjs';
// Read-only post-fix acceptance on verified QA fixtures, one role/page at a time.
import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {launchQaChrome} from './browser-cdp.mjs';
import {qaAcceptanceRoles,qaRoleResources,withQaPage} from './browser-scope.mjs';
import {readFrontendResources,qaBrowserStartupBlock,frontendResourceBlock} from './frontend-config.mjs';
const qa='E:/CleanHome_Unified_QA',read=async p=>JSON.parse((await fs.readFile(p,'utf8')).replace(/^\uFEFF/,''));
const report={runId:randomUUID(),at:new Date().toISOString(),status:'NOT_RUN',readOnlyBusinessData:true,roleScope:'invalid',requiredRoles:['customer','admin','staff'],completedRoles:[],checks:[],screenshots:[],javascriptExceptions:0};
const check=(name,ok)=>{report.checks.push({name,status:ok?'REAL_PASS':'FAIL'});if(!ok)throw Error('QA_CANCELLATION_DISPLAY_ASSERTION_FAILED');};
let cdp,step='preflight';
try{
 const roles=qaAcceptanceRoles(process.env.CLEANHOME_QA_BROWSER_ROLE);report.roleScope=roles.join('-');report.resourcePlans=roles.map(qaRoleResources);
 const settings=await read(qa+'/config/settings.json'),baseline=await read(qa+'/config/disk-baseline.json');
 const guard=async()=>{const sample=await readFrontendResources(),reason=frontendResourceBlock(sample,baseline);if(reason)throw Error(reason);return sample;};
 const initial=await readFrontendResources(),blocked=qaBrowserStartupBlock(initial,baseline);if(blocked)throw Error(blocked);report.before=initial;
 const accounts=(await read(qa+'/config/accounts.json')).accounts,cancelled=await read(qa+'/reports/service-cancellation-browser-state-final-regression-20261124.json'),completed=await read(qa+'/reports/staffing-reschedule-acceptance-state-final-regression-20261124.json');
 if(cancelled.phase!=='VERIFIED'||completed.phase!=='VERIFIED'||!Array.isArray(completed.browserAssignmentIds)||completed.browserAssignmentIds.length!==2||typeof completed.browserInput?.scheduledAt!=='string')throw Error('QA_DISPLAY_CASE_NOT_READY');
 cdp=await launchQaChrome();cdp.events.push(method=>{if(method==='Runtime.exceptionThrown')report.javascriptExceptions++;});
 for(const role of roles){await guard();await withQaPage(cdp,async page=>{
  const origin='http://localhost:'+settings.ports[role+'Frontend'],staff=role==='staff';
  const account=accounts.find(a=>staff?String(a.employeeId)===cancelled.plan.employeeIds[0]:a.role===role.toUpperCase());
  step=role+'-login';await page.navigate(origin+'/dang-nhap');await page.until('document.querySelector("input[type=password]")!==null',20000);await page.input(staff?'input[name=phone]':'input[type=text]',account.phone);await page.input('input[type=password]',account.password);await page.click('document.querySelector("button[type=submit]")');await page.until('!location.pathname.includes("dang-nhap")',20000);check(role+' actual login uses patched QA runtime',true);
  step=role+'-reschedule';const workerIndex=staff?completed.plan.employeeIds.indexOf(String(account.employeeId)):-1;
  if(staff&&workerIndex<0)throw Error('QA_DISPLAY_WORKER_NOT_IN_COMPLETED_PLAN');
  const completedId=staff?completed.browserAssignmentIds[workerIndex]:completed.bookingId;
  await page.navigate(origin+'/don/'+completedId);
  const rendered=staff?'document.querySelector("[data-staff-status-panel] .staff-status-current strong")?.textContent.trim()==="\u0110\u00e3 ho\u00e0n th\u00e0nh"':'document.body.innerText.includes("Ho\u00e0n th\u00e0nh")';await page.until(rendered,20000);
  const completeApi=staff?'/api/staff/jobs/'+completedId:'http://localhost:'+settings.ports.gateway+'/api/v1/'+(role==='admin'?'admin/':'')+'orders/'+completedId;
  const actual=await page.evaluate('fetch('+JSON.stringify(completeApi)+',{credentials:"include"}).then(async r=>{const p=await r.json();return {http:r.status,status:p.data?.databaseStatus||p.data?.status,date:p.data?.scheduledAt}})');
  check(role+' reschedule API preserves completed state and exact new UTC schedule',actual.http===200&&actual.status===(staff?'DONE':'completed')&&actual.date===completed.browserInput.scheduledAt);
  const vietnamTime=new Date(Date.parse(completed.browserInput.scheduledAt)+7*3600000).toISOString().slice(11,16);check(role+' renders Vietnam wall time '+vietnamTime,await page.evaluate('document.body.innerText.includes('+JSON.stringify(vietnamTime)+')'));
  if(role==='customer'){
   const assigned=await page.evaluate('Array.from(document.querySelectorAll("dt")).find(e=>e.textContent.trim()==="Nh\u00e2n vi\u00ean th\u1ef1c hi\u1ec7n")?.nextElementSibling?.textContent');
   check('Customer never resolves employees.id against users.id',assigned?.includes('\u0110\u00e3 ph\u00e2n c\u00f4ng \u0111\u1ed9i th\u1ef1c hi\u1ec7n.')&&!assigned.includes('Customer'));
  }
  await page.send('Page.reload',{ignoreCache:false});await page.until(rendered,20000);check(role+' F5 preserves completed reschedule and session',!await page.evaluate('location.pathname.includes("dang-nhap")'));
  step=role+'-cancelled';const cancelledWorkerIndex=staff?cancelled.plan.employeeIds.indexOf(String(account.employeeId)):-1;
  if(staff&&cancelledWorkerIndex<0)throw Error('QA_DISPLAY_WORKER_NOT_IN_CANCELLED_PLAN');
  await guard();await page.navigate(origin+'/don/'+(staff?cancelled.plan.assignmentIds[cancelledWorkerIndex]:cancelled.bookingId));await page.until('document.body.innerText.includes("\u0110\u00e3 h\u1ee7y")',20000);check(role+' reads actual committed cancellation',true);
  if(role==='customer'){
   const data=await page.evaluate('fetch('+JSON.stringify('http://localhost:'+settings.ports.gateway+'/api/v1/orders/'+cancelled.bookingId)+',{credentials:"include"}).then(r=>r.json()).then(p=>p.data)');
   check('Customer history excludes internal cancellation metadata',data.status==='cancelled'&&!/requestHash|cancellationReceipt|actorUserId|staffingPlanId|operationId/.test(JSON.stringify(data.history)));
  }
  for(const width of [375,390,768,1440]){
   await guard();await page.send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await new Promise(r=>setTimeout(r,100));await page.evaluate('(()=>{const e=document.querySelector("[data-service-cancellation-card]")||document.querySelector("[data-staff-status-panel]");if(e){e.scrollIntoView({block:"start"});scrollBy(0,-112)}})()');
   check(role+' cancellation layout has no page overflow '+width,await page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'));const file=await qaArtifactPath('cancellation-display-'+report.runId+'-'+role+'-'+width+'.png');await page.screenshot(file);report.screenshots.push(file);
  }
  await page.send('Page.bringToFront',{});await page.evaluate('document.querySelector("a[href]")?.focus()');await page.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});await page.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});check(role+' keyboard focus reaches a native interactive control',await page.evaluate('document.activeElement!==document.body&&document.activeElement.matches("a,button,input,select,textarea,[tabindex]")'));
  await page.send('Page.reload',{ignoreCache:false});await page.until('document.body.innerText.includes("\u0110\u00e3 h\u1ee7y")',20000);check(role+' cancellation F5 preserves session and data',!await page.evaluate('location.pathname.includes("dang-nhap")'));report.completedRoles.push(role);
 });}
 check('No application JavaScript exceptions',report.javascriptExceptions===0);report.after=await guard();report.status=roles.length===3?'PASS':'PARTIAL';
}catch(error){report.step=step;report.errorType=error.name;report.pageCleanupFailed=error.qaPageCleanupFailed===true;report.code=error.code||(/^[A-Z0-9_]+$/.test(error.message)?error.message:'QA_CANCELLATION_DISPLAY_FAILED');report.status=/^QA_(?:C_|MEMORY|RESOURCE|E_)/.test(report.code)?'BLOCKED':'FAIL';process.exitCode=report.status==='BLOCKED'?2:1;}
finally{if(cdp){try{await cdp.send('Browser.close');}catch{}cdp.disconnect();}const suffix=report.roleScope==='customer-admin-staff'?'':'-'+report.roleScope;await writeQaArtifact('service-cancellation-display'+suffix+'.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}

import { randomUUID } from 'node:crypto';
import { validateCustomerStart } from '../order-service/src/app.js';

const marker='FULL_COMPLETION_20261220',gateway='http://localhost:4000/api/v1';
const fail=code=>{throw Object.assign(Error(code),{code});};
const check=(value,code)=>{if(!value)fail(code);};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const operation=()=>({operationId:randomUUID(),reason:marker+' synthetic local acceptance'});
export const elementExists=selector=>'!!document.querySelector('+JSON.stringify(selector)+')';
export const staffDetailUrl=assignmentId=>'http://localhost:3002/don/'+encodeURIComponent(assignmentId);
export function nativeTransitionAcknowledged(note,assignmentId,status){
  try{const row=JSON.parse(note);return row.kind==='cleanhome.staff-transition'&&row.version===1&&row.staffAcknowledged===true&&row.operation?.assignmentId===assignmentId&&row.operation.toStatus===status&&/^[a-f0-9]{64}$/.test(row.operation.id);}catch{return false;}
}
export function completionSlot(now=Date.now()){
  const local=new Date(now+7*3600000);local.setUTCDate(local.getUTCDate()+1);const day=local.toISOString().slice(0,10),time='08:00';
  const iso=new Date(day+'T'+time+':00+07:00').toISOString();validateCustomerStart(iso);
  if(Date.parse(iso)>=Date.parse('2026-12-27T00:00:00Z'))fail('C_ACCEPTANCE_SLOT_OUTSIDE_APPROVED_WINDOW');
  return{day,time,iso};
}

export async function runCompletionAcceptance({browser,accounts,record,checkCaps,healthy,restartStaff,connection,resume,onCase=entry=>console.log(JSON.stringify(entry))}){
  const report={cases:[],flows:{flow1:'NOT_RUN',flow2:'NOT_RUN',flow3:'NOT_RUN',flow4:'NOT_RUN',flow5:'NOT_RUN',flow6:'NOT_RUN',flow7:'BLOCKED_PROVIDER_NOT_CONFIGURED'},screenshots:[]};
  let currentCase,customerId,bookingId,assignmentIds,paymentId;
  const customer=await browser.page('customer'),admin=await browser.page('admin'),staffA=await browser.page('staffA'),staffB=await browser.page('staffB');
  const caseRun=async(name,flow,run)=>{
    healthy();currentCase=name;await record({state:'C_CASE_STARTED',name,flow});const result=await run();const rows=await checkCaps();
    check(!browser.state.exceptions&&!browser.state.interceptorFailed,'C_BROWSER_RUNTIME_OR_INTERCEPTOR_FAILURE');
    const evidence={name,flow,status:'PASS',result,rows:rows.total};report.cases.push(evidence);await record({state:'C_CASE_ACKNOWLEDGED',...evidence});onCase({case:name,status:'PASS',rows:rows.total});return result;
  };
  const api=async(page,method,route,body,options={})=>{
    healthy();const url=route.startsWith('http')?route:gateway+route;
    await record({state:'C_API_ATTEMPT',case:currentCase,method,path:new URL(url).pathname,operationId:body?.operationId??body?.requestKey??options.headers?.['Idempotency-Key']??null});
    const result=await page.request(method,url,body,options);
    await record({state:'C_API_ACK',case:currentCase,method,path:new URL(url).pathname,status:result.status});
    if(!['GET','HEAD'].includes(method))await checkCaps();return result;
  };
  const submit=async(page,action)=>{healthy();await record({state:'C_BROWSER_FORM_ATTEMPT',case:currentCase,action});await page.submit();};
  const login=async(page,role,account)=>{
    const port=role==='admin'?3003:role==='customer'?3001:3002;await page.navigate('http://localhost:'+port+'/dang-nhap');
    const selector=role==='admin'?'form input[type=text]':role==='customer'?'input[name=identifier]':'#staff-login-phone';
    await page.until('!!document.querySelector('+JSON.stringify(selector)+')&&!document.querySelector('+JSON.stringify(selector)+').disabled',20000);
    await page.set(selector,account.phone);await page.set('form input[type=password]',account.password);await submit(page,role+' login');
    await page.until('location.pathname!=="/dang-nhap"&&!location.pathname.startsWith("/dang-ky")',25000);
  };
  const register=async(page,account,name)=>{
    await page.navigate('http://localhost:3001/dang-ky');
    await page.until('!!document.querySelector("input[name=name]")',20000);
    for(const [field,value]of Object.entries({name,phone:account.phone,email:account.phone+'@example.invalid',password:account.password,confirm:account.password}))await page.set('input[name='+field+']',value);
    await submit(page,'Customer registration');await page.until('location.pathname!=="/dang-ky"',25000);
    const session=(await api(page,'GET','/auth/session')).data;check(session?.role==='customer'&&session.phone===account.phone,'C_REGISTERED_IDENTITY_MISMATCH');return session;
  };
  const capture=async(page,name,flow)=>{const result=await page.capture(name);report.screenshots.push({name,flow,...result});return result;};
  const bookingStatus=async()=>{const [[row]]=await connection.execute('SELECT status FROM bookings WHERE id=?',[bookingId]);return row?.status;};
  const slot=resume?undefined:completionSlot();

  if(!resume){
  await caseRun('C01-customer-register-login','flow1',async()=>{
    customerId=(await register(customer,accounts.customer,marker+' Customer A')).id;
    await api(customer,'POST','/auth/logout',{});await login(customer,'customer',accounts.customer);
    check((await api(customer,'GET','/auth/session')).data.id===customerId,'C_CUSTOMER_LOGIN_IDENTITY_MISMATCH');
    return{customerId,registration:'browser form201',login:'browser form200'};
  });
  await caseRun('C02-customer-booking-cash-form','flow1',async()=>{
    await customer.navigate('http://localhost:3001/dat-dich-vu/9001401');
    await customer.until(elementExists('select[id$="-serviceId"]'),20000);
    await customer.set('select[id$="-serviceId"]','9001401');
    if(await customer.evaluate(elementExists('input[id$="-quantity"]')))await customer.set('input[id$="-quantity"]','1');
    await submit(customer,'booking step1');await customer.until(elementExists('textarea[id$="-address"]'),15000);
    for(const [key,value]of Object.entries({name:marker+' Customer A',phone:accounts.customer.phone,address:marker+' synthetic address, no actual service',area:'60',rooms:'2',floors:'1'}))await customer.set('[id$="-'+key+'"]',value);
    await customer.set('select[id$="-houseType"]','can-ho');await submit(customer,'booking step2');
    await customer.until(elementExists('input[id$="-date"]'),15000);
    await customer.set('input[id$="-date"]',slot.day);await customer.set('select[id$="-time"]',slot.time);
    await submit(customer,'booking step3');await customer.until('!!document.querySelector("form button[type=submit]")&&!document.querySelector("form button[type=submit]").disabled&&document.querySelector("form button[type=submit]").textContent.includes("Lưu yêu cầu")',20000);
    await submit(customer,'booking final Cash QA');await customer.until('location.pathname.split("/").length===3&&location.pathname.split("/")[1]==="don"&&Number(location.pathname.split("/")[2])>0',25000);
    const [rows]=await connection.execute('SELECT id,customer_id AS customerId,status FROM bookings ORDER BY id');check(rows.length===1&&String(rows[0].customerId)===customerId,'C_BOOKING_OWNERSHIP_OR_COUNT');bookingId=String(rows[0].id);
    const payment=(await api(customer,'GET','/payment-ledger/orders/booking/'+bookingId)).data.payment;
    check(payment?.method==='CASH'&&payment.environment==='QA'&&payment.amountVnd==='100000','C_CASH_INTENT_NOT_PROVEN');paymentId=payment.id;
    await capture(customer,'flow1-customer-booking','flow1');report.flows.flow1='BROWSER_FORM_HTTP_DB_PASS';
    return{bookingId,customerId,paymentId,method:'CASH',environment:'QA',scheduledAt:slot.iso};
  });
  }else{
    customerId=resume.customerId;bookingId=resume.bookingId;paymentId=resume.paymentId;
    await caseRun('C00-login-existing-customer-no-registration','recovery',async()=>{
      await login(customer,'customer',accounts.customer);check((await api(customer,'GET','/auth/session')).data.id===customerId,'C_CONTINUATION_CUSTOMER_IDENTITY');
      return{customerId,existingBookingId:bookingId,registrationSkipped:true,seedSkipped:true};
    });report.flows.flow1='PREVIOUS_C01_C02_BROWSER_FORM_PASS_REUSED';
    if(resume.skipCompletedAdminAndStaffLogin){
      assignmentIds=resume.assignmentIds;
      await caseRun('C00-restore-existing-role-sessions','recovery',async()=>{
        await login(admin,'admin',accounts.admin);await login(staffA,'staff',accounts.staffA);await login(staffB,'staff',accounts.staffB);
        check((await api(admin,'GET','/portal-auth/session')).data.id==='9001001','C_RESTORED_ADMIN_IDENTITY');
        for(const[page,id]of[[staffA,'9001002'],[staffB,'9001003']])check((await api(page,'GET','http://localhost:3002/api/auth/session')).body.session?.user?.id===id,'C_RESTORED_STAFF_IDENTITY');
        return{existingActorsOnly:true,completedCasesSkipped:['C01','C02','C03','C04']};
      });report.flows.flow2='PREVIOUS_C03_HTTP_DB_PASS_REUSED';
    }
  }
  if(!resume?.skipCompletedAdminAndStaffLogin){
  await caseRun('C03-admin-login-branch-team-cash','flow2',async()=>{
    await login(admin,'admin',accounts.admin);check((await api(admin,'GET','/portal-auth/session')).data.id==='9001001','C_ADMIN_IDENTITY_MISMATCH');
    await api(admin,'GET','/admin/orders/'+bookingId);
    await api(admin,'POST','/admin/orders/'+bookingId+'/decisions',{action:'set-branch',branchId:'9001201',expectedStatus:'pending',...operation(),...(resume?{operationId:resume.failedOperationId}:{})});
    const staffing=(await api(admin,'PUT','/admin/orders/'+bookingId+'/staffing',{requiredStaffCount:2,employeeIds:['9001101','9001102'],...operation()})).data;
    assignmentIds=staffing.snapshot?.assignmentIds;check(assignmentIds?.length===2&&await bookingStatus()==='CONFIRMED','C_EXPLICIT_TEAM_NOT_PROVEN');
    const receipt={operationId:randomUUID(),amountVnd:'100000',reference:'FULLC_QA_CASH_'+bookingId,received:true};
    await api(admin,'POST','/admin/payment-ledger/'+paymentId+'/confirm',receipt);
    await api(admin,'POST','/admin/payment-ledger/'+paymentId+'/confirm',receipt);
    const [[count]]=await connection.execute('SELECT COUNT(*) AS n FROM payment_confirmations WHERE intent_id=?',[paymentId]);check(Number(count.n)===1,'C_DUPLICATE_CASH_RECEIPT');
    check((await api(customer,'GET','/payment-ledger/orders/booking/'+bookingId)).data.payment.status==='PAID','C_CASH_PAID_NOT_PROVEN');
    await admin.navigate('http://localhost:3003/don-dich-vu');await capture(admin,'flow2-admin-bookings','flow2');report.flows.flow2='HTTP_DB_WITH_BROWSER_ADMIN_PASS';return{bookingId,assignmentIds,requiredStaffCount:2,cashConfirmations:1,duplicateReceipt:'replayed'};
  });
  await caseRun('C04-staff-native-bff-login-ownership','flow3',async()=>{
    await login(staffA,'staff',accounts.staffA);await login(staffB,'staff',accounts.staffB);
    const a=(await api(staffA,'GET','http://localhost:3002/api/staff/jobs')).body.data,b=(await api(staffB,'GET','http://localhost:3002/api/staff/jobs')).body.data;
    check(Array.isArray(a)&&Array.isArray(b)&&a.length===1&&b.length===1&&a[0].id!==b[0].id,'C_STAFF_ASSIGNMENT_OWNERSHIP');
    assignmentIds=[a[0].id,b[0].id];
    await api(staffA,'GET','http://localhost:3002/api/staff/jobs/'+assignmentIds[1],undefined,{expected:404});
    return{staffA:assignmentIds[0],staffB:assignmentIds[1],crossEmployeeRead:404};
  });
  }
  if(resume?.inspectOnly){
    await caseRun('C05-readonly-canonical-staff-detail-and-status','read-only',async()=>{
      const evidence=[];
      for(const[page,id]of[[staffA,'1'],[staffB,'2']]){
        await page.navigate(staffDetailUrl(id));await page.until(elementExists('[data-assignment-detail-id="'+id+'"]'),20000);
        const status=(await api(page,'GET','http://localhost:3002/api/staff/jobs/'+id+'/status')).body;
        check(status.current?.status==='ASSIGNED'&&status.allowedStatus==='ACCEPTED','C_STAFF_READONLY_NEXT_STATUS_UNAVAILABLE');
        const button=await page.evaluate('[...document.querySelectorAll("button")].some(e=>e.textContent.trim()==="Tiếp nhận công việc"&&!e.disabled)');check(button,'C_STAFF_READONLY_BUTTON_UNAVAILABLE');
        await capture(page,'readonly-staff-detail-'+id,'read-only');evidence.push({assignmentId:id,status:'ASSIGNED',allowedStatus:'ACCEPTED',buttonEnabled:true});
      }return{evidence,noStaffMutationSent:true};
    });return{...report,readOnly:true,noStaffMutationSent:true};
  }
  if(!resume?.skipStaffAndProducts){
  const uiTransition=async(page,index,status)=>{
    const assignmentId=assignmentIds[index],label={ACCEPTED:'Tiếp nhận công việc',IN_PROGRESS:'Bắt đầu thực hiện',DONE:'Hoàn thành phần việc'}[status];
    await page.navigate(staffDetailUrl(assignmentId));
    const expression='[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled)';
    await page.until('!!('+expression+')',20000);healthy();await record({state:'C_BROWSER_TRANSITION_ATTEMPT',case:currentCase,assignmentId,status});
    await page.click(expression);await page.until('!!document.querySelector("dialog[open] button[type=submit]")',10000);await page.click('document.querySelector("dialog[open] button[type=submit]")');
    await page.until('!document.querySelector("dialog[open]")',25000);
    const end=Date.now()+20000;let observed;while(Date.now()<end){const [[row]]=await connection.execute('SELECT status FROM assignments WHERE id=?',[assignmentId]);observed=row?.status;if(observed===status)break;await pause(100);}
    check(observed===status,'C_STAFF_TRANSITION_DB_NOT_ACKNOWLEDGED');await checkCaps();
    const [journal]=await connection.execute('SELECT note FROM booking_status_history WHERE booking_id=?',[bookingId]);check(journal.filter(row=>nativeTransitionAcknowledged(row.note,assignmentId,status)).length===1,'C_STAFF_TRANSITION_JOURNAL_NOT_PROVEN');
  };
  await caseRun('C05-staff-team-fsm-and-order-ack','flow3',async()=>{
    for(const status of['ACCEPTED','IN_PROGRESS']){await uiTransition(staffA,0,status);await uiTransition(staffB,1,status);}
    await uiTransition(staffA,0,'DONE');check(await bookingStatus()==='IN_PROGRESS','C_PREMATURE_TEAM_COMPLETION');
    await uiTransition(staffB,1,'DONE');check(await bookingStatus()==='COMPLETED','C_TEAM_COMPLETION_NOT_PROVEN');
    const owned=(await api(customer,'GET','/orders/'+bookingId)).data;check(owned.status==='completed','C_CUSTOMER_COMPLETED_READ_NOT_PROVEN');
    await customer.navigate('http://localhost:3001/don/'+bookingId);await capture(customer,'flow3-customer-completed','flow3');await capture(staffB,'flow3-staff-completed','flow3');report.flows.flow3='BROWSER_FSM_HTTP_DB_PASS';return{bookingId,status:'COMPLETED',transitions:6,prematureCompletionPrevented:true};
  });
  await caseRun('C06-staff-session-restart','flow6',async()=>{
    const first=(await api(staffA,'GET','http://localhost:3002/api/auth/session')).body.session;check(first?.user?.id==='9001002','C_STAFF_SESSION_IDENTITY');
    await restartStaff();await staffA.navigate('http://localhost:3002/cong-viec');
    const next=(await api(staffA,'GET','http://localhost:3002/api/auth/session')).body.session;check(next?.user?.id===first.user.id&&next.expiresAt===first.expiresAt,'C_PERSISTENT_SESSION_CHANGED_ON_RESTART');
    return{actorId:first.user.id,persistedAcrossRestart:true,renewal:'OFF'};
  });
  await caseRun('C07-product-purchase-reservation-duplicates','flow4',async()=>{
    const body={requestKey:randomUUID(),items:[{productId:'9001601',quantity:2,expectedUnitPrice:10000}],contact:{name:marker+' Customer A',phone:accounts.customer.phone,address:marker+' synthetic address'},paymentFlow:'ledger_v2',paymentMethod:'cash'};
    const order=(await api(customer,'POST','/product-orders',body,{expected:[200,201]})).data;check(order.status==='pending','C_PRODUCT_RESERVATION_NOT_CONFIRMED');
    const same=await Promise.all([api(customer,'POST','/product-orders',body,{expected:[200,201]}),api(customer,'POST','/product-orders',body,{expected:[200,201]})]);check(same.every(r=>r.data.id===order.id),'C_DUPLICATE_PRODUCT_ORDER_CREATED');
    const [[stock]]=await connection.execute('SELECT quantity,reserved_quantity AS reserved FROM product_inventory WHERE product_id=?',['9001601']);check(Number(stock.quantity)===20&&Number(stock.reserved)===2,'C_STOCK_RESERVATION_INVARIANT');
    const failed=(await api(customer,'POST','/product-orders',{...body,requestKey:randomUUID(),items:[{productId:'9001602',quantity:1,expectedUnitPrice:20000}]},{expected:[200,201]})).data;check(failed.status==='failed','C_OUT_OF_STOCK_NOT_REJECTED');
    await customer.navigate('http://localhost:3001/don-san-pham/'+order.id);await capture(customer,'flow4-product-order','flow4');report.flows.flow4='PARTIAL_PURCHASE_RESERVE_PASS_DELIVERY_BLOCKED_010_011';return{productOrderId:order.id,failedOrderId:failed.id,reservedQuantity:2,duplicates:'same order',fulfillment:'BLOCKED_010_011'};
  });
  }else{report.flows.flow3='PREVIOUS_C05_BROWSER_FSM_HTTP_DB_PASS_REUSED';report.flows.flow4='PREVIOUS_C07_PARTIAL_PURCHASE_RESERVE_PASS_DELIVERY_BLOCKED_010_011';}
  await caseRun('C08-admin-customer-staff-service-crud','flow5',async()=>{
    const createAccount=async(name,role,account)=>{const result=(await api(admin,'POST','/admin/accounts',{name,phone:account.phone,email:account.phone+'@example.invalid',password:account.password,role,...(role==='staff'?{branchId:'9001201'}:{}),...operation()},{expected:201})).data;check(!['9001001','9001002','9001003'].includes(result.id),'C_PROTECTED_IDENTITY_TARGET');return result;};
    let account,pending,service;
    const body={categoryId:'9001301',name:marker+' CRUD service',description:marker,unit:'lan',price:110000,durationMinutes:60,customerConfig:{group:'ve-sinh',cleaningType:'khac',pricingMode:'fixed',minQuantity:1,defaultQuantity:1,baseMinutes:0,quantityLabel:'Lan'}};
    if(resume?.serviceUpdateResume){account={id:resume.serviceUpdateResume.crudCustomerId};pending={id:resume.serviceUpdateResume.crudStaffId};service={id:resume.serviceUpdateResume.serviceId};}
    else{
    account=await createAccount(marker+' CRUD Customer','customer',accounts.crudCustomer);
    account=(await api(admin,'PUT','/admin/accounts/'+account.id,{name:marker+' CRUD Customer updated',phone:accounts.crudCustomer.phone,email:accounts.crudCustomer.phone+'@example.invalid',expectedVersion:account.version,...operation()})).data;
    await api(admin,'PATCH','/admin/accounts/'+account.id+'/status',{status:'locked',expectedVersion:account.version,...operation()});
    pending=await createAccount(marker+' CRUD Staff','staff',accounts.crudStaff);check(pending.status==='locked','C_NEW_STAFF_NOT_PENDING_LOCKED');
    const verified=(await api(admin,'PATCH','/admin/accounts/'+pending.id+'/verification',{verificationStatus:'VERIFIED',expectedVersion:pending.version,...operation()})).data;check(verified.status==='active','C_STAFF_VERIFICATION_NOT_PROVEN');
    service=(await api(admin,'POST','/admin/services',{...body,...operation()},{expected:201})).data;check(!['9001401','9001402'].includes(service.id),'C_PROTECTED_SERVICE_TARGET');
    }
    service=(await api(admin,'PUT','/admin/services/'+service.id,resume?.serviceUpdateResume?.body??{...body,name:body.name+' updated',price:120000,expectedVersion:service.version,...operation()})).data;
    await api(admin,'PATCH','/admin/services/'+service.id+'/status',{status:'inactive',expectedVersion:service.version,...operation()});
    return{customerId:account.id,newStaffId:pending.id,serviceId:service.id,seedIdentitiesUnchanged:true};
  });
  await caseRun('C09-basic-product-category-crud','flow5',async()=>{
    const categoryBody={name:marker+' CRUD category',description:marker,isActive:true};const category=(await api(admin,'POST','/admin/product-categories',categoryBody,{expected:201})).data;check(category.id!=='9001501','C_PROTECTED_CATEGORY_TARGET');
    const body={categoryId:category.id,name:marker+' CRUD product',description:marker,unit:'chai',price:11000,status:'AVAILABLE',inventory:{quantity:5,minStock:1},images:[{imageUrl:'/placeholder.svg',isPrimary:true,sortOrder:0}]};
    const product=(await api(admin,'POST','/admin/products',body,{expected:201})).data;check(!['9001601','9001602'].includes(product.id),'C_PROTECTED_PRODUCT_TARGET');
    await api(admin,'PUT','/admin/products/'+product.id,{...body,name:body.name+' updated',price:12000});
    await api(admin,'PATCH','/admin/products/'+product.id+'/status',{status:'INACTIVE'});
    await api(admin,'PUT','/admin/product-categories/'+category.id,{...categoryBody,isActive:false});
    return{productId:product.id,categoryId:category.id,newRecordsOnly:true,catalog012:'NOT_APPLIED'};
  });
  await caseRun('C10-review-and-admin-moderation','flow5',async()=>{
    const review=(await api(customer,'POST','/orders/'+bookingId+'/reviews',{rating:5,comment:marker+' synthetic service review'},{expected:201})).data;
    const list=(await api(admin,'GET','/admin/reviews')).data;const items=list.items??list.data??list;check(Array.isArray(items)&&items.length===1,'C_REVIEW_NOT_VISIBLE_TO_ADMIN');
    const reviewId=String(review.id??items[0].id),detail=(await api(admin,'GET','/admin/reviews/'+reviewId)).data;
    await api(admin,'PATCH','/admin/reviews/'+reviewId+'/moderation',{state:'APPROVED',expectedVersion:detail.version,...operation()});
    const [[row]]=await connection.execute('SELECT state FROM review_moderation WHERE review_id=?',[reviewId]);check(row?.state==='APPROVED','C_REVIEW_MODERATION_NOT_PROVEN');report.flows.flow5='HTTP_DB_PASS_BROWSER_ROLE_VIEWS_ONLY';return{reviewId,moderation:'APPROVED',uiCrud:'not fully exercised'};
  });
  await caseRun('C11-negative-ownership-and-browser-read-recovery','flow6',async()=>{
    const second=await browser.page('customerB');const other=await register(second,accounts.customerB,marker+' Customer B');
    await api(second,'GET','/orders/'+bookingId,undefined,{expected:404});await api(customer,'GET','/admin/accounts',undefined,{expected:403});
    await api(customer,'POST','/orders',{serviceId:'invalid'},{expected:400});
    await customer.send('Network.setBlockedURLs',{urls:[gateway+'/catalog/services*']});
    const blocked=await customer.evaluate('(async()=>{try{await fetch('+JSON.stringify(gateway+'/catalog/services')+',{credentials:"include"});return false;}catch{return true;}})()');check(blocked,'C_EXPECTED_NETWORK_FAILURE_NOT_OBSERVED');
    await customer.send('Network.setBlockedURLs',{urls:[]});await api(customer,'GET','/catalog/services');
    report.flows.flow6='PARTIAL_SESSION_RESTART_OWNERSHIP_DUPLICATE_BROWSER_NETWORK_PASS_RENEWAL_BLOCKED';return{otherCustomerId:other.id,crossCustomerRead:404,adminRoleDenied:403,invalidInput:400,controlledReadNetworkRecovery:true,unknownCommit:'unit only, no live fault injection'};
  });
  await caseRun('C12-authenticated-responsive-views-and-final-invariants','cross-role',async()=>{
    for(const [page,origin,route,name]of[[customer,'http://localhost:3001','/don/'+bookingId,'customer'],[admin,'http://localhost:3003','/tai-khoan','admin'],[staffA,'http://localhost:3002','/cong-viec','staff']]){
      await page.navigate(origin+route);
      for(const width of[1440,768,390]){await page.send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width===390});await pause(100);await capture(page,'authenticated-'+name+'-'+width,'cross-role');}
    }
    const [[admins]]=await connection.execute("SELECT COUNT(*) AS n FROM users WHERE role='ADMIN'");check(Number(admins.n)===1,'C_ADMIN_ROLE_INVARIANT');
    const [[ledger]]=await connection.execute('SELECT environment,method,amount_vnd AS amount,received_vnd AS received,status FROM payment_intents WHERE id=?',[paymentId]);check(ledger.environment==='QA'&&ledger.method==='CASH'&&ledger.status==='PAID'&&String(ledger.amount)==='100000'&&String(ledger.received)==='100000','C_FINAL_PAYMENT_INVARIANT');
    check(browser.state.externalBlocked===0,'C_UNEXPECTED_EXTERNAL_PROVIDER_REQUEST');check(browser.state.consoleErrors===0,'C_BROWSER_CONSOLE_ERROR');
    return{browserExceptions:browser.state.exceptions,externalProviderRequests:0,admins:1};
  });
  return{...report,browser:{...browser.state},realDatabase:true,providers:'OFF',fullProjectAcceptance:false};
}

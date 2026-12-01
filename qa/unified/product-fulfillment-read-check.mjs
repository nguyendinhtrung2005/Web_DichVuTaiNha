// Mandatory owner-session acceptance checks. Read-only API calls, no credential or DB loading.
import{product010QaTarget as t}from'./product-fulfillment-profile.mjs';
const fail=code=>{throw Error(code)};
export const product010RequiredRealCases=Object.freeze([
 ['ADMIN_LEDGER_PHYSICAL_NAME_PAGINATION','API_MYSQL'],
 ['CUSTOMER_PRODUCT_CASH_UNPAID','API_MYSQL'],['ADMIN_CASH_RECEIPT_BOUND','API_MYSQL'],
 ['UNPAID_CANCEL_RESERVED_RELEASE','API_MYSQL'],['DELIVERY_ATOMIC_CONSUME','API_MYSQL'],
 ['DUPLICATE_CONCURRENCY_AND_UNKNOWN_COMMIT','API_MYSQL'],['RESTART_SAME_OPERATION_RECOVERY','API_MYSQL'],
 ['PROTECTED_352_SOURCE_AND_CLONE','API_MYSQL'],['POST010_PENDING_BACKUP_RESTORE_INDEPENDENT','RECOVERY_MYSQL'],
 ['CUSTOMER_ADMIN_BROWSER_CURRENT_BUILD','BROWSER'],['OWNED_CLEANUP_AND_SHUTDOWN','CONTROL']
].map(([id,kind])=>Object.freeze({id,kind,required:true,status:'NOT_RUN'})));
export async function assertProductAdminLedgerRead({request,identity,expectedIntents,customerName,marker}){
 if(identity?.db!==t.database||identity.port!==3309||identity.uuid!==t.uuid||identity.principal!==t.appUser+'@127.0.0.1')fail('QA_PRODUCT010_READ_TARGET_NOT_PROVEN');
 if(typeof request!=='function'||!Array.isArray(expectedIntents)||!expectedIntents.length||expectedIntents.length>3||new Set(expectedIntents.map(x=>x.id)).size!==expectedIntents.length||typeof customerName!=='string'||!customerName||typeof marker!=='string'||!/^[A-Z0-9_]{3,80}$/.test(marker))fail('QA_PRODUCT010_READ_FIXTURE_INVALID');
 const ids=new Map(expectedIntents.map(x=>[x.id,x]));let calls=0;
 const page=async(filters)=>{const q=new URLSearchParams(Object.entries({page:'1',limit:'2',...filters}));calls++;const r=await request('/admin/payment-ledger?'+q,{method:'GET'});if(r?.status!==200)fail('QA_PRODUCT010_ADMIN_LEDGER_HTTP_FAILURE');const p=r.data;if(!p||!Array.isArray(p.items)||!Number.isSafeInteger(p.total)||p.total<0||p.limit!==2||p.page!==Number(q.get('page'))||p.items.length>2)fail('QA_PRODUCT010_ADMIN_LEDGER_DTO_INVALID');
 for(const i of p.items)if(!i||typeof i.customerName!=='string'||!i.customerName||['full_name','customer_name','password_hash'].some(k=>Object.hasOwn(i,k)))fail('QA_PRODUCT010_ADMIN_LEDGER_NAME_CONTRACT');
 for(let n=1;n<p.items.length;n++){const a=p.items[n-1],b=p.items[n];if(!Number.isFinite(Date.parse(a.createdAt))||!Number.isFinite(Date.parse(b.createdAt))||a.createdAt<b.createdAt||a.createdAt===b.createdAt&&a.id<b.id)fail('QA_PRODUCT010_ADMIN_LEDGER_SORT_INVALID')}
 return p;};
 await page({});
 const filter={q:marker,kind:'product',method:'CASH',environment:'QA'},first=await page(filter),all=[...first.items];
 if(first.total!==expectedIntents.length)fail('QA_PRODUCT010_ADMIN_LEDGER_FILTER_INVALID');
 for(let n=2;n<=Math.ceil(first.total/2);n++){const next=await page({...filter,page:String(n)});if(next.total!==first.total)fail('QA_PRODUCT010_ADMIN_LEDGER_COUNT_DRIFT');all.push(...next.items)}
 if(all.length!==ids.size||new Set(all.map(x=>x.id)).size!==ids.size)fail('QA_PRODUCT010_ADMIN_LEDGER_PAGINATION_INVALID');
 for(const row of all){const expected=ids.get(row.id);if(!expected||row.customerName!==customerName||row.orderType!=='product'||row.orderId!==expected.orderId||row.customerId!==expected.customerId||row.amountVnd!==expected.amountVnd||row.status!==expected.status||row.method!=='CASH'||row.environment!=='QA')fail('QA_PRODUCT010_ADMIN_LEDGER_FIXTURE_BINDING_INVALID');}
 return{checked:true,caseId:'ADMIN_LEDGER_PHYSICAL_NAME_PAGINATION',requests:calls,rowsChecked:all.length,sqlWrites:0,classification:'OWNER_SESSION_DECIDES_REAL_OR_MOCK'};
}

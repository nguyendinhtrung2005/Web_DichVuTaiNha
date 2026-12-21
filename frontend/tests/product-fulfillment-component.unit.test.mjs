// Real component handlers with deferred API responses. MOCK_PASS only; no browser, socket or MySQL.
import test from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';import{createRequire}from'node:module';import vm from'node:vm';
const ts=createRequire(import.meta.url)('typescript'),op='86a01f22-dbd7-4458-b652-d05140d9f302';
const plain=x=>JSON.parse(JSON.stringify(x)),deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject}};
function compile(file,deps,globals={}){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../packages/'+file,import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,...globals,require:n=>{if(n in deps)return deps[n];throw Error('UNEXPECTED_MODULE:'+n)}});return exports}
const core=compile('core/src/product-fulfillment.ts',{}),commands=compile('ui/src/components/admin/product-fulfillment-command.ts',{'@cleanhome/core':core});
class ApiError extends Error{constructor(message,status,code){super(message);this.status=status;this.code=code}}
const walk=function*(n){if(Array.isArray(n)){for(const x of n)yield*walk(x);return}if(!n||typeof n!=='object'||!n.props)return;yield n;for(const x of Object.values(n.props))if(x&&typeof x==='object')yield*walk(x)};
function screen({stored=true}={}){
 const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)},c={actorId:'3',orderId:'9',operationId:op,expectedRevision:1,reason:'QA complete original request',status:'COMPLETED'};
 if(stored)commands.rememberProductCommand(storage,c);
 const slots=[],effects=[],reads=[],writes=[];let index=0,mounted=true,queued=false,tree,refreshes=0,afterUnmount=0;
 const equal=(a,b)=>a&&b&&a.length===b.length&&a.every((x,i)=>Object.is(x,b[i]));
 const schedule=()=>{if(mounted&&!queued){queued=true;queueMicrotask(()=>{queued=false;if(mounted)render()})}};
 const hooks={useState(initial){const n=index++;slots[n]??={value:typeof initial==='function'?initial():initial};return[slots[n].value,v=>{if(!mounted){afterUnmount++;return}const x=typeof v==='function'?v(slots[n].value):v;if(!Object.is(x,slots[n].value)){slots[n].value=x;schedule()}}]},useRef(initial){const n=index++;return slots[n]??={current:initial}},useEffect(fn,deps){const n=index++,old=slots[n];if(!old||!equal(old.deps,deps)){slots[n]={deps,cleanup:old?.cleanup};effects.push(()=>{slots[n].cleanup?.();slots[n].cleanup=fn()})}}};
 hooks.useMemo=(fn,deps)=>{const n=index++;if(!slots[n]||!equal(slots[n].deps,deps))slots[n]={value:fn(),deps};return slots[n].value};
 hooks.useSyncExternalStore=(_subscribe,getSnapshot)=>{index++;return getSnapshot()};
 const browserSnapshot=compile('ui/src/components/shared/use-browser-snapshot.ts',{'react':hooks});
 const api={ProductOrderApiError:ApiError,recoverProductFulfillmentOperation(id,key){const d=deferred();reads.push({id,key,...d});return d.promise},updateProductOrderStatus(id,status,body){const d=deferred();writes.push({id,status,body:plain(body),...d});return d.promise}};
 const jsx={jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})};
 const entry=compile('ui/src/components/admin/admin-product-fulfillment.tsx',{'react':hooks,'../shared/use-browser-snapshot':browserSnapshot,'react/jsx-runtime':jsx,'@cleanhome/core':core,'../../common':{useData:()=>({user:{id:'3'},role:'admin'})},'../ui/button':{Button:'Button'},'../ui/input':{Input:'Input'},'./admin-dialog':{AdminDialog:'AdminDialog'},'./admin-shared':{formatAdminTime:String},'./product-fulfillment-command':commands,'./admin-product-orders-api':api},{window:{sessionStorage:storage},crypto:{randomUUID:()=>{throw Error('MUST_NOT_REPLACE_PENDING_UUID')}},queueMicrotask});
 const order={id:'9',fulfillment:{status:'pending',revision:1,completedAt:null,cancelledAt:null,recoveryPending:false,operationId:null,capabilities:{deliver:true,cancel:false,recover:false}}};
 function render(){index=0;tree=entry.AdminProductFulfillment({order,onUpdated:async()=>{refreshes++}});while(effects.length)effects.shift()()}
 render();
 return{reads,writes,c,storage,get refreshes(){return refreshes},get afterUnmount(){return afterUnmount},get tree(){return tree},button(label){return[...walk(tree)].find(n=>n.type==='Button'&&n.props.children===label)},async flush(){await new Promise(setImmediate);await new Promise(setImmediate)},unmount(){for(const s of slots)s?.cleanup?.();mounted=false}};
}
const recoverLabel='Đối chiếu / tiếp tục cùng thao tác',resendLabel='Gửi lại đúng yêu cầu, cùng mã';
test('missing durable command never auto-retries a write or replaces the stored UUID',async()=>{
 const s=screen();await s.flush();s.button(recoverLabel).props.onClick();await s.flush();
 s.reads[0].reject(new ApiError('Command not found',404,'PRODUCT_OPERATION_NOT_FOUND'));await s.flush();
 assert.equal(s.writes.length,0);assert.deepEqual(plain(commands.readProductCommand(s.storage,'3','9')),s.c);
 assert(s.button(resendLabel),'explicit same-request continuation must be available');
 s.unmount();
});
test('explicit continuation sends exactly the original UUID/body once and only forgets it after committed ACK',async()=>{
 const s=screen();await s.flush();s.button(recoverLabel).props.onClick();await s.flush();s.reads[0].reject(new ApiError('Command not found',404,'PRODUCT_OPERATION_NOT_FOUND'));await s.flush();
 const b=s.button(resendLabel);assert(b);b.props.onClick();b.props.onClick();await s.flush();
 assert.equal(s.writes.length,1);assert.deepEqual({id:s.writes[0].id,status:s.writes[0].status,...s.writes[0].body},{id:'9',status:'COMPLETED',operationId:op,expectedRevision:1,reason:s.c.reason});
 assert(commands.readProductCommand(s.storage,'3','9'));
 s.writes[0].resolve({operationId:op,state:'COMMITTED',replayed:false,fulfillment:{status:'completed'}});await s.flush();
 assert.equal(commands.readProductCommand(s.storage,'3','9'),null);assert.equal(s.refreshes,1);s.unmount();
});
test('uncertain lookup keeps the command guarded and offers no write retry',async()=>{
 const s=screen();await s.flush();s.button(recoverLabel).props.onClick();await s.flush();s.reads[0].reject(new ApiError('Unavailable',503,'PRODUCT_OPERATION_UNCONFIRMED'));await s.flush();
 assert.equal(s.writes.length,0);assert.equal(s.button(resendLabel),undefined);assert(commands.readProductCommand(s.storage,'3','9'));s.unmount();
});
test('late lookup failure after unmount cannot offer a write into another screen',async()=>{
 const s=screen();await s.flush();s.button(recoverLabel).props.onClick();await s.flush();s.unmount();s.reads[0].reject(new ApiError('Command not found',404,'PRODUCT_OPERATION_NOT_FOUND'));await s.flush();assert.equal(s.afterUnmount,0);assert.equal(s.writes.length,0);
});

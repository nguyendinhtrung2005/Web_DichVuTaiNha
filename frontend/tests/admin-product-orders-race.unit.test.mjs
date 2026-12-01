// Exercises the real list component/handlers with deferred API responses; no browser or DB.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import vm from 'node:vm'
const require=createRequire(import.meta.url),ts=require('typescript')
class ApiError extends Error{constructor(message,status=503,code='QA_ERROR'){super(message);this.status=status;this.code=code}}
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject}}
const response=id=>({items:[{id,customerId:'9',customerName:'QA synthetic',status:'PENDING',recipientName:'QA synthetic',recipientPhone:'',deliveryAddress:'QA address',note:'',totalAmount:42000,createdAt:'2026-11-28T00:00:00Z',updatedAt:'2026-11-28T00:00:00Z',completedAt:null,cancelledAt:null,itemCount:1,items:[],capabilities:{statusMutation:false}}],page:1,pageSize:10,total:1})
const walk=function*(node){if(Array.isArray(node)){for(const x of node)yield*walk(x);return}if(!node||typeof node!=='object'||!node.props)return;yield node;for(const v of Object.values(node.props))if(v&&typeof v==='object')yield*walk(v)}
const find=(tree,predicate)=>[...walk(tree)].find(predicate)
function screen(){
 const slots=[],requests=[],effects=[];let cursor=0,tree,mounted=true,queued=false,afterUnmountSetters=0
 const equal=(a,b)=>a&&b&&a.length===b.length&&a.every((x,i)=>Object.is(x,b[i]))
 const schedule=()=>{if(mounted&&!queued){queued=true;queueMicrotask(()=>{queued=false;if(mounted)render()})}}
 const hooks={useState(initial){const n=cursor++;if(!slots[n])slots[n]={value:typeof initial==='function'?initial():initial};return[slots[n].value,v=>{if(!mounted){afterUnmountSetters++;return}const next=typeof v==='function'?v(slots[n].value):v;if(!Object.is(next,slots[n].value)){slots[n].value=next;schedule()}}]},useRef(initial){const n=cursor++;return(slots[n]??={current:initial})},useCallback(fn,deps){const n=cursor++;if(!slots[n]||!equal(slots[n].deps,deps))slots[n]={fn,deps};return slots[n].fn},useEffect(fn,deps){const n=cursor++,old=slots[n];if(!old||!equal(old.deps,deps)){slots[n]={deps,cleanup:old?.cleanup};effects.push(()=>{slots[n].cleanup?.();slots[n].cleanup=fn()})}}}
 const source=readFileSync(new URL('../packages/ui/src/components/admin/admin-product-orders.tsx',import.meta.url),'utf8')+'\nexport { ProductOrderList as TestProductOrderList }\n',exports={}
 const components=new Proxy({},{get:(_,name)=>String(name)})
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,URLSearchParams,Promise,queueMicrotask,require(name){if(name==='react')return hooks;if(name==='react/jsx-runtime')return{jsx:(type,props,key)=>({type,props,key}),jsxs:(type,props,key)=>({type,props,key})};if(name==='./admin-product-orders-api')return{ProductOrderApiError:ApiError,listProductOrders(filters){const d=deferred();requests.push({filters,...d});return d.promise}};if(name==='../../common')return{Field:'Field',money:String,useData:()=>({})};if(name==='./admin-shared')return{...components,AdminLoading:'AdminLoading',AdminEmpty:'AdminEmpty',AdminPageHeader:'AdminPageHeader',formatAdminTime:String};return components}})
 function render(){cursor=0;tree=exports.TestProductOrderList();while(effects.length)effects.shift()()}
 render()
 return{requests,get tree(){return tree},async flush(){await new Promise(setImmediate);await new Promise(setImmediate)},async search(value){find(tree,n=>n.type==='Input'&&n.props.type==='search').props.onChange({target:{value}});await this.flush()},ids(){return[...new Set([...walk(tree)].filter(n=>n.type==='AreaLink'&&n.props.href?.startsWith('/don-mua/')).map(n=>n.props.href.slice('/don-mua/'.length)))]},loading(){return!!find(tree,n=>n.type==='AdminLoading')},error(){return find(tree,n=>typeof n.type==='function'&&n.type.name==='ErrorState')},unmount(){for(const s of slots)s?.cleanup?.();mounted=false},get afterUnmountSetters(){return afterUnmountSetters}}
}
test('late list responses cannot replace the newest product-order filter',async()=>{const s=screen();await s.search('older');await s.search('latest');s.requests[2].resolve(response('303'));await s.flush();s.requests[0].resolve(response('101'));s.requests[1].resolve(response('202'));await s.flush();assert.deepEqual(s.ids(),['303']);s.unmount()})
test('a stale failure cannot erase the latest successful filtered list',async()=>{const s=screen();await s.search('latest');s.requests[1].resolve(response('303'));await s.flush();s.requests[0].reject(new ApiError('QA old response failed'));await s.flush();assert.equal(s.error(),undefined);assert.deepEqual(s.ids(),['303']);s.unmount()})
test('stale finally cannot clear loading while the newest request is pending',async()=>{const s=screen();await s.search('latest');s.requests[0].resolve(response('101'));await s.flush();assert.equal(s.loading(),true);s.requests[1].resolve(response('303'));await s.flush();assert.equal(s.loading(),false);assert.deepEqual(s.ids(),['303']);s.unmount()})
test('unmounted list cannot publish results into a later user/session scope',async()=>{const s=screen();s.unmount();s.requests[0].resolve(response('101'));await s.flush();assert.equal(s.afterUnmountSetters,0)})
test('two retry requests with the same filters still accept only the latest result',async()=>{const s=screen();s.requests[0].reject(new ApiError('QA initial failure'));await s.flush();const retry=s.error().props.retry;retry();retry();await s.flush();s.requests[2].resolve(response('303'));await s.flush();s.requests[1].resolve(response('202'));await s.flush();assert.deepEqual(s.ids(),['303']);s.unmount()})

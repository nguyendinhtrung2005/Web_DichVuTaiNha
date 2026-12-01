// React, HTTP and repository doubles only. No MySQL or business writes.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import vm from 'node:vm'
const require=createRequire(import.meta.url),ts=require('typescript')
function load(name,requireModule){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../packages/ui/src/components/admin/'+name,import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:requireModule,AbortController,URLSearchParams});return exports}
const user={id:'99',name:'Actual QA Admin',role:'admin',status:'active'}
const data=()=>({get s(){throw Error('API_MODE_READ_LOCAL_DEMO')},user,role:'admin'})
function deps(id,api=true){if(id==='react')return{useState:v=>[v,()=>{}],useEffect(){},useRef:v=>({current:v})};if(id==='../../common')return{useData:data,money:String,csv(){},Field:'label'};if(id==='@/lib/env')return{PORTAL_API_ENABLED:api};if(id==='./admin-api-overview')return{AdminApiOverview:'ACTUAL_API_OVERVIEW'};if(id==='react/jsx-runtime')return require(id);return new Proxy({},{get:(t,k)=>k==='getAdminDataError'||k==='getAdminCommerceDataError'?()=>null:k==='ORDER_STATUS_LABEL'?{}:()=>null})}
for(const[name,exportName]of [['admin-dashboard.tsx','AdminDashboard'],['admin-reports.tsx','AdminReports']]){
 test(exportName+' API mode must not read or render local demo state',()=>{const component=load(name,id=>deps(id))[exportName];const tree=component();assert.equal(tree.type,'ACTUAL_API_OVERVIEW')})
 test(exportName+' keeps existing local implementation when API mode is explicitly disabled',()=>{const component=load(name,id=>deps(id,false))[exportName];const tree=component();assert.equal(typeof tree.type,'function')})
}

function overviewFixture(handler){let i=0,actor=user;const states=[],effects=[],requests=[],exports=[];const view=load('admin-api-overview.tsx',id=>{
 if(id==='react')return{useEffect(fn){effects.push(fn)},useState(initial){const n=i++;return[states[n]??initial,value=>{states[n]=typeof value==='function'?value(states[n]):value}]}};
 if(id==='../../common')return{useData:()=>({get s(){throw Error('API_VIEW_READ_LOCAL_DEMO')},user:actor,role:'admin'}),csv(...args){exports.push(args)}};
 if(id==='@/lib/admin-service-order-report')return{loadAdminServiceOrderReport(from,to,signal){requests.push({from,to,signal});return handler(from,to,signal)},adminServiceOrderReportCsvRows(report){return[['Total',report.total]]}};
 if(id==='@/lib/config')return{ORDER_STATUS_LABEL:{pending:'Pending',confirmed:'Confirmed',in_progress:'In progress',completed:'Completed',cancelled:'Cancelled'}};
 if(id==='react/jsx-runtime')return require(id);
 return new Proxy({},{get:(t,k)=>k==='Input'?'input':k==='Button'?'button':String(k)})
 }).AdminApiOverview;
 return{states,effects,requests,exports,render(){i=0;return view({title:'Actual report'})},actor(value){actor=value}}
}
const report=(total=5)=>({from:null,to:null,total,statusCounts:{pending:total-2,confirmed:1,in_progress:0,completed:1,cancelled:0},generatedAt:'2026-11-26T08:00:00Z'})
function find(tree,match){if(!tree||typeof tree!=='object')return null;if(match(tree))return tree;for(const c of Array.isArray(tree.props?.children)?tree.props.children:[tree.props?.children]){if(Array.isArray(c)){for(const child of c){const value=find(child,match);if(value)return value}}else{const value=find(c,match);if(value)return value}}return null}
const total=tree=>find(tree,node=>Object.hasOwn(node.props||{},'data-admin-report-total'))
const settle=()=>new Promise(setImmediate)
test('API overview waits for server counts and exports those exact counts without local revenue',async()=>{let resolve;const f=overviewFixture(()=>new Promise(r=>resolve=r));assert.equal(total(f.render()),null);const cleanup=f.effects.at(-1)();assert.equal(f.requests.length,1);assert.equal(total(f.render()),null);resolve(report(7));await settle();const tree=f.render();assert.equal(total(tree).props['data-admin-report-total'],7);assert.equal(JSON.stringify(tree).includes('Doanh thu'),false);find(tree,node=>node.type==='button'&&node.props.children==='Xuất CSV').props.onClick();assert.equal(f.exports[0][2][0][1],7);cleanup()})
test('API error has no zero-valued or seeded fallback report',async()=>{const f=overviewFixture(()=>Promise.reject(Error('Synthetic HTTP503')));f.render();f.effects.at(-1)();await settle();const tree=f.render();assert.equal(total(tree),null);assert.ok(find(tree,node=>node.props?.role==='alert'))})
test('API overview does not query for an unauthorized/expired account',()=>{const f=overviewFixture(()=>{throw Error('MUST_NOT_QUERY')});f.actor(null);const tree=f.render();f.effects.at(-1)();assert.equal(f.requests.length,0);assert.equal(total(tree),null)})
test('date filters abort old requests and stale results cannot replace the current API range',async()=>{const pending=[];const f=overviewFixture(()=>new Promise(resolve=>pending.push(resolve)));f.render();const old=f.effects.at(-1)();old();f.states[0]='2026-11-01';f.states[1]='2026-11-26';assert.equal(total(f.render()),null);const stop=f.effects.at(-1)();assert.equal(f.requests[0].signal.aborted,true);assert.equal(f.requests[1].from,'2026-11-01');assert.equal(f.requests[1].to,'2026-11-26');pending[0](report(99));await settle();assert.equal(total(f.render()),null);pending[1]({...report(3),from:'2026-11-01',to:'2026-11-26'});await settle();assert.equal(total(f.render()).props['data-admin-report-total'],3);stop()})
test('reversed date ranges stay local validation errors without requesting a misleading report',()=>{const f=overviewFixture(()=>{throw Error('MUST_NOT_QUERY')});f.states[0]='2026-11-27';f.states[1]='2026-11-01';const tree=f.render();f.effects.at(-1)();assert.equal(f.requests.length,0);assert.equal(total(tree),null);assert.ok(find(tree,n=>n.props?.role==='alert'))})
test('logout or account switch removes report counts before any subsequent request',async()=>{const f=overviewFixture(()=>Promise.resolve(report()));f.render();f.effects.at(-1)();await settle();assert.ok(total(f.render()));f.actor({...user,id:'different-admin'});assert.equal(total(f.render()),null);f.actor(null);assert.equal(total(f.render()),null)})

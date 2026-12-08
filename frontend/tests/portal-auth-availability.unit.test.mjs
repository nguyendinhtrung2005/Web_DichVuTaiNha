import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
function render(role,path,{state=null,status='unavailable',portalStatus='unavailable',unified=false,user=null}={}){
 const exports={},effects=[],components=new Proxy({},{get:(_,n)=>String(n)});
 const source=fs.readFileSync(new URL('../packages/ui/src/portal.tsx',import.meta.url),'utf8').replace('function PortalScreen(','export function PortalScreen(');
 const code=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 vm.runInNewContext(code,{exports,require(n){
 if(n==='react')return {useEffect:f=>effects.push(f),useRef:v=>({current:v}),useState:v=>[v,()=>{}],useSyncExternalStore:(_subscribe,get)=>get()};
 if(n==='react/jsx-runtime')return {jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props}),Fragment:'Fragment'};
 if(n==='next/navigation')return {useRouter:()=>({replace(){},push(){}}),useSearchParams:()=>new URLSearchParams()};
 if(n==='@/lib/store')return {useAppState:()=>state,useCurrentUser:()=>user,useDataStatus:()=>({status,error:'Catalog offline'})};
 if(n==='@/lib/env')return {CUSTOMER_API_ENABLED:true,PORTAL_API_ENABLED:true,IS_UNIFIED_APP:unified};
 if(n==='@/lib/portal-auth')return {portalAuthSnapshot:()=>({status:portalStatus,user:null,error:'Auth offline'}),portalAuthServerSnapshot:()=>({status:portalStatus,user:null}),subscribePortalAuth(){}};
 if(n==='@/components/shared/route-policy')return {AREA_HOME:{},safeReturnTo:()=> '/',validAreaPath:(_r,p)=>p.length===1};
 return components;
 }});return exports.PortalScreen({role,path});
}
function* walk(n){if(Array.isArray(n)){for(const i of n)yield*walk(i);return}if(!n||!n.props)return;yield n;for(const v of Object.values(n.props))if(v&&typeof v==='object')yield*walk(v)}
const has=(n,name)=>[...walk(n)].some(e=>e.type===name||e.type?.name===name);
for(const role of ['customer','admin'])for(const state of ['loading','unavailable'])for(const route of ['dang-nhap','dang-ky'])test(role+' '+route+' remains available when bootstrap '+state,()=>{const tree=render(role,[route],{status:state,portalStatus:state});assert.equal(has(tree,'Auth'),true);assert.equal(has(tree,'AdminProducts'),false)});
test('Customer private product orders remain closed when data bootstrap is unavailable',()=>{const tree=render('customer',['don-san-pham']);assert.equal(has(tree,'ProductOrdersPage'),false);assert.equal(has(tree,'Auth'),false);assert.equal(has(tree,'CustomerLayout'),true)});
test('Guest product order login gate uses the centered Customer container',()=>{const tree=render('customer',['don-san-pham'],{state:{}});assert.ok([...walk(tree)].some(node=>node.props.className==='ch-container'));assert.equal(has(tree,'ProductOrdersPage'),false)});
test('Authenticated product orders keep their existing page container',()=>{const user={id:'customer-1',role:'customer'},tree=render('customer',['don-san-pham'],{state:{},user});assert.equal(has(tree,'ProductOrdersPage'),true);assert.equal([...walk(tree)].some(node=>node.props.className==='ch-container'),false)});
test('Admin private catalog remains closed when session identity is unavailable',()=>{const tree=render('admin',['san-pham']);assert.equal(has(tree,'AdminProducts'),false);assert.equal(has(tree,'Auth'),false);assert.equal(has(tree,'AdminEmpty'),true)});
test('Invalid Customer nested auth path cannot bypass data or routing guard',()=>{assert.equal(has(render('customer',['dang-nhap','invalid']),'Auth'),false)});

test('Admin login form cannot issue two writes before the next render',async()=>{
 const raw=fs.readFileSync(new URL('../packages/ui/src/portal.tsx',import.meta.url),'utf8');const code=ts.transpileModule('export '+raw.slice(raw.indexOf('function InternalAuth(')),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 let count=0,navigation=0,resolve,index=0;const pending=new Promise(r=>resolve=r),exports={};
 vm.runInNewContext(code,{exports,Error,require:()=>({jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})}),useRouter:()=>({push(){navigation++}}),useState:v=>[index++===0?'SYNTHETIC':index===2?'UNIT_ONLY':v,()=>{}],useRef:v=>({current:v}),loginPortal:()=>{count++;return pending},toast:{success(){}},HOME_PATH:{admin:'/'},titles:{admin:'Admin'},Sparkles:'Sparkles',Panel:'Panel',Field:'Field',Btn:'Btn',Empty:'Empty'});
 const tree=exports.InternalAuth({role:'admin',register:false}),form=[...walk(tree)].find(n=>n.type==='form');const a=form.props.onSubmit({preventDefault(){}}),b=form.props.onSubmit({preventDefault(){}});const writes=count;resolve();await Promise.all([a,b]);assert.equal(writes,1);assert.equal(navigation,1);
});

import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import vm from 'node:vm'
const require=createRequire(import.meta.url),ts=require('typescript')
function screen(role,path,user={id:'99',role:'admin',status:'active'}){
 const source=readFileSync(new URL('../packages/ui/src/portal.tsx',import.meta.url),'utf8')+'\nexport { PortalScreen as TestPortalScreen }\n',exports={}
 const components=new Proxy({},{get:(_,name)=>name}),policy={}
 vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../packages/ui/src/components/shared/route-policy.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports:policy,URL})
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,URLSearchParams,require(id){
  if(id==='@/components/shared/route-policy')return policy
  if(id==='react/jsx-runtime')return require(id)
  if(id==='react')return {useState:v=>[v,()=>{}],useRef:v=>({current:v}),useEffect(){},useSyncExternalStore:(s,g)=>g()}
  if(id==='next/navigation')return {useRouter:()=>({replace(){}}),useSearchParams:()=>new URLSearchParams()}
  if(id==='@/lib/store')return {useAppState:()=>({}),useCurrentUser:()=>user,useDataStatus:()=>({ready:true})}
  if(id==='@/lib/portal-auth')return {...components,portalAuthSnapshot:()=>({status:'authenticated',user}),portalAuthServerSnapshot:()=>({status:'authenticated',user})}
  if(id==='@/lib/env')return {PORTAL_API_ENABLED:true,CUSTOMER_API_ENABLED:true,IS_UNIFIED_APP:false}
  if(id==='./common')return {...components,Context:{Provider:'CONTEXT'}}
  return components
 }})
 return exports.TestPortalScreen({role,path})
}
function find(node,type){if(!node||typeof node!=='object')return null;if(node.type===type)return node;for(const value of Object.values(node.props||{})){for(const child of Array.isArray(value)?value:[value]){const got=find(child,type);if(got)return got}}return null}
test('Admin products menu route reaches existing real API component',()=>assert.ok(find(screen('admin',['san-pham']),'AdminProducts')))
test('Admin product order list route reaches existing real API component',()=>assert.ok(find(screen('admin',['don-mua']),'AdminProductOrders')))
test('Admin product order detail preserves ID and list/detail separation',()=>assert.equal(find(screen('admin',['don-mua','42']),'AdminProductOrders')?.props.id,'42'))
test('Customer product routes retain the Customer implementation',()=>{const customer={id:'1',role:'customer',status:'active'};const tree=screen('customer',['san-pham'],customer);assert.ok(find(tree,'Products'));assert.equal(find(tree,'AdminProducts'),null);assert.equal(find(screen('customer',['don-san-pham','42'],customer),'ProductOrdersPage')?.props.id,'42')})
test('Anonymous and wrong-role users cannot render Admin product components',()=>{for(const actor of [null,{id:'1',role:'customer',status:'active'},{id:'2',role:'staff',status:'active'}]){for(const path of [['san-pham'],['don-mua','42']]){const tree=screen('admin',path,actor);assert.equal(find(tree,'AdminProducts'),null);assert.equal(find(tree,'AdminProductOrders'),null)}}})

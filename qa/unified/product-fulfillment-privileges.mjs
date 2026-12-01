// Pure proposal builder and SHOW GRANTS verifier. Never connects, reads credentials or executes DCL.
// Database-level underscore escaping follows the existing DDL-only bootstrap policy.
// References: https://dev.mysql.com/doc/refman/9.7/en/grant.html (object quoting/wildcard rules).
import{product010QaTarget as t,product010FixtureCaps as caps,product010Privileges as privileges}from'./product-fulfillment-profile.mjs';
const bt=String.fromCharCode(96),quote=name=>bt+name+bt,app=t.appUser+'@127.0.0.1',ddl='cleanhome_qa_ddl010@127.0.0.1';
const source='cleanhome_unified_qa_20261123',ddlPrivileges=['ALTER','CREATE','INSERT','REFERENCES','SELECT'];
const fail=()=>{throw Error('PRODUCT010_PRIVILEGE_SCOPE_REJECTED')};
function mode(value){if(typeof value!=='boolean')fail()}
function schemaScope(name,partial){mode(partial);if(![source,t.database,t.recoveryDatabase].includes(name))fail();return quote(partial?name:name.replaceAll('_','\\_'))+'.*'}
const account=user=>"'"+user+"'@'127.0.0.1'";
export function product010PrivilegePlan(partialRevokes){
 mode(partialRevokes);
 const statements=[
  {phase:'createAppUser',sql:'CREATE USER '+account(t.appUser)+' IDENTIFIED WITH caching_sha2_password BY ?',parameters:['OWNER_LOCAL_DPAPI_APP_PASSWORD']},
  {phase:'grantAppRead',sql:'GRANT SELECT ON '+schemaScope(t.database,partialRevokes)+' TO '+account(t.appUser)},
  ...Object.keys(caps).map(table=>({phase:'grantInsert_'+table,sql:'GRANT INSERT ON '+quote(t.database)+'.'+quote(table)+' TO '+account(t.appUser)})),
  ...privileges.update.map(table=>({phase:'grantUpdate_'+table,sql:'GRANT UPDATE ON '+quote(t.database)+'.'+quote(table)+' TO '+account(t.appUser)})),
  {phase:'grantRecovery',sql:'GRANT CREATE, ALTER, INSERT, REFERENCES, SELECT ON '+schemaScope(t.recoveryDatabase,partialRevokes)+' TO '+account('cleanhome_qa_ddl010')}
 ];
 return{status:'PROPOSAL_ONLY',execution:false,partialRevokes,createUserCount:1,grantCount:21,maximumDCL:22,statements,appPrincipal:app,ddlPrincipal:ddl,sourceWrites:false,sourceGrantsChanged:false,rootUsedAsApp:false};
}
function unescapeSchema(raw,partial){mode(partial);if(partial){if(raw.includes('\\'))fail();return raw}if(/(^|[^\\])[_%]/.test(raw)||/\\(?![_%])/.test(raw))fail();return raw.replaceAll('\\_','_').replaceAll('\\%','%')}
function grants(lines,principal,partial){
 mode(partial);if(!Array.isArray(lines)||!lines.length||lines.length>32)fail();const got=new Map();
 for(const line of lines){
  if(typeof line!=='string'||/\b(?:WITH|IDENTIFIED|REVOKE|PROXY|ALL)\b/.test(line))fail();
  const m=/^GRANT ([A-Z_, ]+) ON (.+) TO (.+)$/.exec(line);if(!m||m[3].replaceAll(bt,'').replaceAll("'",'')!==principal)fail();
  const ps=m[1].split(',').map(x=>x.trim()).sort();if(new Set(ps).size!==ps.length)fail();
  if(m[2]==='*.*'&&ps.join(',')==='USAGE')continue;
  const object=/^\x60([a-z0-9_\\]+)\x60\.(\*|\x60([a-z0-9_]+)\x60)$/.exec(m[2]);if(!object)fail();
  const db=object[2]==='*'?unescapeSchema(object[1],partial):object[1];
  if(![source,t.database,t.recoveryDatabase].includes(db)||object[2]!=='*'&&db!==t.database)fail();
  const key=db+'.'+(object[2]==='*'?'*':object[3]);if(got.has(key))fail();got.set(key,ps);
 }
 return got;
}
function exact(got,want){if(got.size!==want.size)fail();for(const[k,v]of want)if(JSON.stringify(got.get(k))!==JSON.stringify(v))fail();return[...got].map(([scope,permissions])=>({scope,permissions}))}
export function verifyProduct010AppGrants(lines,partialRevokes){
 const want=new Map([[t.database+'.*',['SELECT']],...Object.keys(caps).map(table=>[t.database+'.'+table,['INSERT',...(privileges.update.includes(table)?['UPDATE']:[])]])]);
 return{principal:app,scopes:exact(grants(lines,app,partialRevokes),want),sourceAccess:false,recoveryAccess:false,globalPrivileges:[],delete:false};
}
export function verifyProduct010RecoveryGrants(lines,partialRevokes){
 const want=new Map([[source+'.*',['SELECT']],[t.database+'.*',ddlPrivileges],[t.recoveryDatabase+'.*',ddlPrivileges]]);
 return{principal:ddl,scopes:exact(grants(lines,ddl,partialRevokes),want),sourceWrite:false,globalPrivileges:[],drop:false};
}

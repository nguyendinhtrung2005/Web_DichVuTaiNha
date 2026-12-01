// Privilege plan/metadata tests only; no MySQL user creation or grants.
import test from'node:test';import assert from'node:assert/strict';
import{product010PrivilegePlan,verifyProduct010AppGrants,verifyProduct010RecoveryGrants}from'../../qa/unified/product-fulfillment-privileges.mjs';
import{product010QaTarget as t,product010FixtureCaps as caps,product010Privileges as p}from'../../qa/unified/product-fulfillment-profile.mjs';
const q=String.fromCharCode(96),scope=(db,partial)=>q+(partial?db:db.replaceAll('_','\\_'))+q+'.*',principal=name=>q+name+q+'@'+q+'127.0.0.1'+q;
function appLines(partial){return['GRANT USAGE ON *.* TO '+principal(t.appUser),'GRANT SELECT ON '+scope(t.database,partial)+' TO '+principal(t.appUser),...Object.keys(caps).map(table=>'GRANT INSERT'+(p.update.includes(table)?', UPDATE':'')+' ON '+q+t.database+q+'.'+q+table+q+' TO '+principal(t.appUser))]}
function ddlLines(partial){return['GRANT USAGE ON *.* TO '+principal('cleanhome_qa_ddl010'),...['cleanhome_unified_qa_20261123',t.database,t.recoveryDatabase].map((db,i)=>'GRANT '+(i===0?'SELECT':'SELECT, INSERT, REFERENCES, CREATE, ALTER')+' ON '+scope(db,partial)+' TO '+principal('cleanhome_qa_ddl010'))]}
for(const partial of[false,true]){
 test('proposal contains exactly one CREATE USER and21GRANT when partial_revokes='+partial,()=>{const plan=product010PrivilegePlan(partial);assert.equal(plan.execution,false);assert.equal(plan.statements.length,22);assert.equal(plan.statements.filter(x=>x.sql.startsWith('CREATE USER ')).length,1);assert.equal(plan.statements.filter(x=>x.sql.startsWith('GRANT ')).length,21);assert(plan.statements[0].sql.endsWith('BY ?'));assert(!plan.statements.some(x=>/\b(?:DROP|DELETE|ALL|SHUTDOWN|SUPER|OPTION|REVOKE|UPDATE ON .+users)\b/.test(x.sql)));assert(plan.statements.filter(x=>x.phase.startsWith('grantInsert_')).every(x=>x.sql.includes(q+t.database+q+'.')));assert(plan.statements[1].sql.includes(scope(t.database,partial)))});
 test('valid application grants retain UPDATE only on six mutable tables '+partial,()=>{const r=verifyProduct010AppGrants(appLines(partial),partial);assert.equal(r.scopes.length,14);assert.equal(r.scopes.filter(x=>x.permissions.includes('UPDATE')).length,6);assert.equal(r.sourceAccess,false)});
 test('DDL recovery grants add only the separate target and keep source read-only '+partial,()=>{const r=verifyProduct010RecoveryGrants(ddlLines(partial),partial);assert.equal(r.scopes.length,3);assert.equal(r.sourceWrite,false)});
}
for(const [name,change]of[
 ['source access',ls=>ls.push('GRANT SELECT ON '+scope('cleanhome_unified_qa_20261123',false)+' TO '+principal(t.appUser))],
 ['global permission',ls=>ls.push('GRANT SELECT ON *.* TO '+principal(t.appUser))],
 ['user mutation',ls=>{ls[2]=ls[2].replace('GRANT INSERT','GRANT INSERT, UPDATE')}],
 ['delete permission',ls=>{ls[2]=ls[2].replace('GRANT INSERT','GRANT INSERT, DELETE')}],
 ['grant option',ls=>{ls[1]+=' WITH GRANT OPTION'}],
 ['wrong host',ls=>{ls[0]=ls[0].replace('127.0.0.1','localhost')}],
 ['unescaped wildcard schema',ls=>{ls[1]=ls[1].replaceAll('\\_','_')}],
 ['missing scope',ls=>ls.pop()]
])test('application grant verifier fails closed for '+name,()=>{const ls=appLines(false);change(ls);assert.throws(()=>verifyProduct010AppGrants(ls,false),/PRIVILEGE_SCOPE_REJECTED/)});
test('UNKNOWN partial_revokes is never accepted',()=>{for(const value of[undefined,null,'OFF',0])assert.throws(()=>product010PrivilegePlan(value),/PRIVILEGE_SCOPE_REJECTED/)});
test('recovery principal cannot acquire source INSERT',()=>{const ls=ddlLines(false);ls[1]=ls[1].replace('GRANT SELECT','GRANT SELECT, INSERT');assert.throws(()=>verifyProduct010RecoveryGrants(ls,false),/PRIVILEGE_SCOPE_REJECTED/)});

test('exported privilege allowlists cannot be expanded by a caller',()=>{assert.throws(()=>p.update.push('users'));assert.throws(()=>p.insert.push('refund_obligations'));assert.equal(product010PrivilegePlan(false).grantCount,21)});

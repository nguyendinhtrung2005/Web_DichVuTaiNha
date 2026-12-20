import test from'node:test';import assert from'node:assert/strict';import{catalogWriteSchemaModel,evaluateCatalogWriteSchema,inspectCatalogWriteSchema}from'../service-service/src/catalog-write-schema.js';
import{readFileSync}from'node:fs';
const model=catalogWriteSchemaModel(),copy=()=>structuredClone(model);

test('reviewed Catalog SQL accepts LF and Windows CRLF with the same pinned content',()=>{
 const lf=readFileSync(new URL('../../databases/proposals/012_catalog_write_receipts.PROPOSAL.sql',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 assert.deepEqual(catalogWriteSchemaModel(lf),catalogWriteSchemaModel(lf.replace(/\n/g,'\r\n')));
});
test('Catalog SQL content drift still fails closed for either line ending',()=>{
 const lf=readFileSync(new URL('../../databases/proposals/012_catalog_write_receipts.PROPOSAL.sql',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 for(const text of [lf,lf.replace(/\n/g,'\r\n')]){
  for(const changed of [text.replace('CHECK(resource_id>0)','CHECK(resource_id>=0)'),text+'\nDROP TABLE users;'])
   assert.throws(()=>catalogWriteSchemaModel(changed),{code:'CATALOG_WRITE_SCHEMA_UNPROVEN'});
 }
 assert.throws(()=>catalogWriteSchemaModel(null),{code:'CATALOG_WRITE_SCHEMA_UNPROVEN'});
});
test('012 is one additive table,10columns,3indexes,1FK,6CHECKs pinned by SHA256',()=>{assert.equal(model.tables.length,1);assert.equal(model.columns.length,10);assert.equal(new Set(model.indexes.map(x=>x.indexName)).size,3);assert.equal(model.foreignKeys.length,1);assert.equal(model.checks.length,6)});
test('complete typed Catalog schema is APPLIED and property order is irrelevant',()=>{const s=copy();s.tables=[{engine:'InnoDB',tableCollation:'utf8mb4_0900_ai_ci',tableName:'catalog_write_receipts'}];assert.equal(evaluateCatalogWriteSchema(s).state,'APPLIED')});
test('NOT_APPLIED requires a known version and no partial metadata',()=>{const s={serverVersion:'9.6.0',tables:[],columns:[],indexes:[],foreignKeys:[],checks:[]};assert.equal(evaluateCatalogWriteSchema(s).state,'NOT_APPLIED');assert.equal(evaluateCatalogWriteSchema({...s,columns:model.columns}).state,'PARTIAL');assert.equal(evaluateCatalogWriteSchema({...s,serverVersion:undefined}).state,'PARTIAL')});
for(const[name,change]of[
 ['missing column',s=>s.columns.pop()],['unsigned actor FK',s=>s.columns.find(x=>x.columnName==='actor_user_id').columnType='bigint unsigned'],['wrong ascii collation',s=>s.columns[0].collationName='ascii_general_ci'],['missing default',s=>s.columns.at(-1).defaultValue=null],['generated column drift',s=>s.columns[0].generationExpression='id+1'],['extra index',s=>s.indexes.push({...s.indexes[0],indexName:'unexpected'})],['cross-schema FK',s=>s.foreignKeys[0].sameSchema=0],['cascading audit deletion',s=>s.foreignKeys[0].deleteRule='CASCADE'],['disabled check',s=>s.checks[0].enforced='NO'],['changed JSON integrity',s=>s.checks.at(-1).clause='before_version IS NULL'],['missing check',s=>s.checks.pop()],['unknown server',s=>s.serverVersion='unknown']])test('Catalog readiness fails closed: '+name,()=>{const s=copy();change(s);assert.equal(evaluateCatalogWriteSchema(s).state,'PARTIAL')});
test('known MySQL charset/escaped CHECK rendering is semantically equivalent',()=>{const s=copy();s.checks=s.checks.map(c=>({...c,clause:c.clause.replace(/'([^']*)'/g,(_m,v)=>'_utf8mb4'+String.fromCharCode(92)+"'"+v+String.fromCharCode(92)+"'")}));assert.equal(evaluateCatalogWriteSchema(s).state,'APPLIED')});
test('Catalog inspector uses exactly six SELECTs and never grants/applies/mutates',async()=>{const rows=[[{version:'9.6.0'}],model.tables,model.columns,model.indexes,model.foreignKeys,model.checks],calls=[];const result=await inspectCatalogWriteSchema({execute:async(sql,args)=>{assert.match(sql,/^SELECT /);calls.push(sql);return[rows[calls.length-1]]}});assert.equal(result.state,'APPLIED');assert.equal(calls.length,6);assert.equal(result.sqlWritesPerformed,false)});
test('query error is a blocked read, never an absent/ready schema',async()=>{const result=await inspectCatalogWriteSchema({execute:async()=>{throw Error('UNIT_READ_DENIED')}});assert.equal(result.state,'BLOCKED_METADATA_READ');assert.equal(result.sqlWritesPerformed,false)});

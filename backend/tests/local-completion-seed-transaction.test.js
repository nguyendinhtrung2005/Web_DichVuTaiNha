import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {unitTarget} from './fixtures/checkpoint-target.mjs';
import { prepareTeamDatabase } from '../../scripts/prepare-team-database.mjs';
import { inspectLocalDatabasePlan } from '../../scripts/check-local-database-plan.mjs';
import { localCompletionFixturePlan } from '../scripts/local-completion-fixture-plan.mjs';
import {createFixtureSeedExecutor} from '../scripts/local-completion-seed-transaction.mjs';

const plan=localCompletionFixturePlan({target:unitTarget}),planText=JSON.stringify(plan,null,2)+'\n';
const approvedFixtureSha256=createHash('sha256').update(planText).digest('hex');
const applyReviewedFixtureSeed=createFixtureSeedExecutor({reviewedPlanSha256:approvedFixtureSha256,expectedTarget:unitTarget});
const {sql:schemaSql}=await prepareTeamDatabase('cleanhome_team_local'),schema=inspectLocalDatabasePlan(schemaSql);
// Public synthetic encodings used only by this fake connection, never for login.
const unitHash=value=>'$scrypt$v=1$N=131072,r=8,p=1$'+Buffer.alloc(16,value).toString('base64url')+'$'+Buffer.alloc(32,value+1).toString('base64url');
function fixture(options={}) {
  const calls=[],events=[],rows=new Map(schema.tableNames.map(table=>[table,0]));if(options.existing)rows.set('bookings',1);
  let inserts=0,committed=false;
  const connection={
    config:{host:unitTarget.host,port:unitTarget.port,database:unitTarget.database},
    async execute(sql,parameters=[]) {
      calls.push({sql,parameters});
      if(sql.startsWith('SELECT @@'))return[[{port:options.port??3310,serverUuid:plan.target.serverUuid,dataDirectory:plan.target.dataDirectory,databaseName:plan.target.database,fkChecks:1}]];
      if(sql.includes('information_schema.TABLES'))return[schema.tableNames.map(name=>({name,engine:'InnoDB'}))];
      if(sql.includes('REFERENTIAL_CONSTRAINTS'))return[[{total:76}]];
      if(sql.includes('TABLE_CONSTRAINTS'))return[[{total:35,enforced:35}]];
      if(sql.startsWith('SELECT COUNT')){if(committed&&options.readAfterCommitFails)throw Error('UNIT_READ_FAILED');return[[{total:rows.get(sql.match(/`([a-z_]+)`$/)[1])}]];}
      if(sql.startsWith('INSERT')){inserts++;if(inserts===options.failAt)throw Error('UNIT_INSERT_FAILED');const item=plan.seed.statements.find(item=>item.sql===sql);assert.ok(item);rows.set(item.table,item.rows);return[{affectedRows:item.rows}];}
      throw Error('UNEXPECTED_UNIT_SQL');
    },
    async beginTransaction(){calls.push({sql:'BEGIN'});if(options.beginFails)throw Error('UNIT_BEGIN_LOST');},
    async commit(){calls.push({sql:'COMMIT'});committed=true;if(options.commitFails)throw Error('UNIT_COMMIT_LOST');},
    async rollback(){calls.push({sql:'ROLLBACK'});if(options.rollbackFails)throw Error('UNIT_ROLLBACK_LOST');for(const table of rows.keys())rows.set(table,0);},
    destroy(){calls.push({sql:'DESTROY'});if(options.destroyFails)throw Error('UNIT_DESTROY_FAILED');},
  };
  const input={planText,schemaSql,approvedSha256:approvedFixtureSha256,hashes:{admin:unitHash(7),staffA:unitHash(8),staffB:unitHash(9)},connection,
    checkpoint:async event=>{events.push(event);if(options.journalFailsAfterAck&&event.state==='SEED_COMMIT_ACKNOWLEDGED')throw Error('UNIT_JOURNAL_FAILED');},
    attestation:{ownedProcess:true,candidatesPersistedDpapi:true,privateAclVerified:true,exclusiveJournalCreated:true,checkpointBVerified:true},now:Date.parse('2026-12-21T00:00:00Z')};
  return{calls,events,rows,input,run:()=>applyReviewedFixtureSeed(input)};
}

test('seed cannot begin without explicit approval, exact plan or private operator preflight',async()=>{
  for(const mutate of [input=>{delete input.approvedSha256;},input=>{input.planText+=' ';},input=>{input.attestation.ownedProcess=false;},input=>{input.hashes.admin='PLAINTEXT_UNIT_ONLY';},input=>{input.hashes.staffA=input.hashes.staffB;}]){
    const f=fixture();mutate(f.input);await assert.rejects(f.run);assert.equal(f.calls.length,0);
  }
});
test('wrong live connection or existing business data stops before BEGIN or any INSERT',async()=>{
  for(const options of[{port:3306},{existing:true}]){const f=fixture(options);await assert.rejects(f.run,{code:options.existing?'EXISTING_DATA_STOP_NO_SEED':'SEED_TARGET_NOT_ATTESTED'});assert.ok(f.calls.length>0);assert.ok(f.calls.every(c=>c.sql.startsWith('SELECT')));}
});

test('seed refuses a wrong client host/port/schema before querying or starting a transaction',async()=>{
 for(const patch of[{host:'198.51.100.1'},{port:3306},{port:3309},{database:'mysql'}]){const f=fixture();Object.assign(f.input.connection.config,patch);await assert.rejects(f.run,{code:'SEED_TARGET_NOT_ATTESTED'});assert.equal(f.calls.length,0);}
});
test('all29 seed rows require one transaction, exact parameterized INSERTs and COMMIT ACK/read-back',async()=>{
  const f=fixture();assert.equal((await f.run()).state,'SEED_VERIFIED');assert.equal(f.calls.filter(c=>c.sql==='BEGIN').length,1);assert.equal(f.calls.filter(c=>c.sql==='COMMIT').length,1);
  assert.equal(f.calls.filter(c=>c.sql.startsWith('INSERT')).length,16);assert.equal([...f.rows.values()].reduce((a,b)=>a+b,0),29);assert.ok(f.calls.every(c=>!['ROLLBACK','DESTROY'].includes(c.sql)));
  assert.ok(f.events.every(e=>Object.values(f.input.hashes).every(hash=>!JSON.stringify(e).includes(hash))));
});
test('mid-seed failure rolls back once with ACK and never retries or commits',async()=>{
  const f=fixture({failAt:4});await assert.rejects(f.run,{code:'SEED_FAILED_ROLLBACK_ACKNOWLEDGED'});assert.equal(f.calls.filter(c=>c.sql==='ROLLBACK').length,1);assert.equal(f.calls.filter(c=>c.sql.startsWith('INSERT')).length,4);
  assert.equal([...f.rows.values()].reduce((a,b)=>a+b,0),0);assert.ok(f.calls.every(c=>c.sql!=='COMMIT'));
});
test('lost COMMIT ACK discards even if destroy throws; never ROLLBACK/retry an uncertain commit',async()=>{
  const f=fixture({commitFails:true,destroyFails:true});await assert.rejects(f.run,{code:'SEED_COMMIT_OUTCOME_UNKNOWN'});assert.equal(f.calls.filter(c=>c.sql==='DESTROY').length,1);assert.ok(f.calls.every(c=>c.sql!=='ROLLBACK'));assert.equal(f.events.at(-1).noRetry,true);
});
test('unconfirmed ROLLBACK or BEGIN stops and discards without replay or destructive cleanup',async()=>{
  for(const options of[{failAt:2,rollbackFails:true},{beginFails:true}]){const f=fixture(options);await assert.rejects(f.run,{code:options.beginFails?'SEED_BEGIN_OUTCOME_UNKNOWN':'SEED_ROLLBACK_UNCONFIRMED'});assert.equal(f.calls.filter(c=>c.sql==='DESTROY').length,1);assert.ok(f.calls.every(c=>!/^DROP|^DELETE|^RESET|^TRUNCATE/.test(c.sql)));}
});
test('a verification/journal failure after COMMIT ACK preserves known committed state and never rolls back',async()=>{
  for(const options of[{readAfterCommitFails:true},{journalFailsAfterAck:true}]){const f=fixture(options);await assert.rejects(f.run,{code:'SEED_COMMITTED_VERIFICATION_UNAVAILABLE'});assert.ok(f.calls.every(c=>c.sql!=='ROLLBACK'));assert.equal(f.events.at(-1).commitAcknowledged,true);}
});

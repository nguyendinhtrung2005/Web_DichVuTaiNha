// Metadata inspection only. Never applies DDL, backfills, backups or financial writes.
import {ledgerTables} from './payment-v2-domain.js';
import {paymentSchemaColumns,paymentUniqueKeys,paymentForeignKeyMetadataSql,paymentForeignKeyProblems,paymentCheckTables} from './payment-v2-schema.js';
const invalid=()=>{throw Object.assign(Error('PAYMENT_CHECK_EXPRESSION_UNSUPPORTED'),{code:'PAYMENT_CHECK_EXPRESSION_UNSUPPORTED'})};
/** Fail closed; MySQL9.6 may serialize simple literal delimiters as \\ beside quotes. No general unescape/eval. */
export function canonicalPaymentCheck(input){
 const tokens=[];const re=/\s+|`(?:``|[^`])+`|\\'[A-Za-z0-9_]+\\'|'(?:''|[^'])*'|[A-Za-z_][A-Za-z0-9_]*|\d+|>=|<=|<>|!=|[=><(),]/gy;let at=0,m;
 while(at<input.length){re.lastIndex=at;m=re.exec(input);if(!m)invalid();const v=m[0];at=re.lastIndex;if(/^\s+$/.test(v))continue;if(v.startsWith("\\'")&&v.endsWith("\\'"))tokens.push(['string',v.slice(2,-2)]);else if(v.startsWith("'"))tokens.push(['string',v.slice(1,-1).replaceAll("''", "'")]);else if(v.startsWith('`'))tokens.push(['word',v.slice(1,-1).replaceAll('``','`').toLowerCase()]);else if(/^\d+$/.test(v))tokens.push(['number',BigInt(v).toString()]);else tokens.push([/^[a-z_]/i.test(v)?'word':'symbol',v.toLowerCase()]);}
 let i=0;const match=v=>tokens[i]?.[0]!=='string'&&tokens[i]?.[1]===v;const take=v=>{if(!match(v))invalid();i++};
 function atom(){const t=tokens[i];if(!t)invalid();if(match('(')){i++;const v=or();take(')');return v}if(t[0]==='word'&&/^_(?:utf8mb4|utf8mb3|utf8|ascii|latin1)$/.test(t[1])&&tokens[i+1]?.[0]==='string')i++;const value=tokens[i++];if(!value||!['word','number','string'].includes(value[0]))invalid();return value}
 function compare(){const left=atom();if(match('is')){i++;const not=match('not');if(not)i++;take('null');return ['is-null',left,not]}
  if(match('in')){i++;take('(');const values=[atom()];while(match(',')){i++;values.push(atom())}take(')');return ['in',left,values.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]}
  if(tokens[i]?.[0]==='symbol'&&['=','>','<','>=','<=','<>','!='].includes(tokens[i][1])){const op=tokens[i++][1];return [op==='!='?'<>':op,left,atom()]};return left;}
 function combine(op,read){const first=read();if(!match(op))return first;const values=[first];while(match(op)){i++;values.push(read())}const flat=values.flatMap(v=>v[0]===op?v.slice(1):[v]);return [op,...flat.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]}
 const and=()=>combine('and',compare);function or(){return combine('or',and)}const tree=or();if(i!==tokens.length)invalid();return JSON.stringify(tree);
}
export function paymentSqlChecks(sql){
 const result={};const re=/CONSTRAINT\s+`?([a-z0-9_]+)`?\s+CHECK\s*\(/ig;let m;
 while((m=re.exec(sql))){let depth=1,i=re.lastIndex,quote=false;const start=i;
  for(;i<sql.length;i++){const c=sql[i];if(c==="'"){if(quote&&sql[i+1]==="'"){i++;continue}quote=!quote}else if(!quote){if(c==='(')depth++;if(c===')'&&!--depth)break}}
  if(depth||quote||result[m[1]])invalid();result[m[1]]=canonicalPaymentCheck(sql.slice(start,i));re.lastIndex=i+1;
 }return result;
}
export function analyzePaymentMigration(sql){
 const clean=sql.replace(/^\s*--.*$/gm,'');if(/\b(?:SELECT|INSERT|DELETE|DROP|TRUNCATE|RENAME|REPLACE|GRANT|REVOKE|CALL|LOAD)\b/i.test(clean.replace(/'(?:''|[^'])*'/g,"''")))throw Error('PAYMENT_MIGRATION_STATEMENT_UNEXPECTED');const statements=clean.split(';').map(s=>s.trim()).filter(Boolean),tables=[];
 if(statements.length!==7)throw Error('PAYMENT_MIGRATION_STATEMENTS_UNEXPECTED');
 for(const s of statements){const create=/^CREATE\s+TABLE\s+([a-z_]+)\s*\(/i.exec(s);if(create){if(!ledgerTables.includes(create[1])||tables.includes(create[1])||!/ENGINE\s*=\s*InnoDB/i.test(s))throw Error('PAYMENT_MIGRATION_TABLE_UNEXPECTED');tables.push(create[1])}else if(!/^ALTER\s+TABLE\s+product_orders\s+ADD\s+COLUMN\s+payment_choice\s+VARCHAR\(20\)\s+NULL\s+AFTER\s+payment_method,\s*ADD\s+CONSTRAINT\s+chk_product_payment_choice_v2\s+CHECK\s*\([\s\S]*\)$/i.test(s))throw Error('PAYMENT_MIGRATION_STATEMENT_UNEXPECTED');}
 const checks=paymentSqlChecks(clean),checkTables={};for(const statement of statements){const table=/^(?:CREATE|ALTER)\s+TABLE\s+([a-z_]+)/i.exec(statement)?.[1];for(const name of Object.keys(paymentSqlChecks(statement)))checkTables[name]=table;}if(tables.length!==6||Object.keys(checks).length!==17||Object.entries(paymentCheckTables).some(([name,table])=>checkTables[name]!==table))throw Error('PAYMENT_MIGRATION_MODEL_UNEXPECTED');
 const sqlKeys=[];
 for(const statement of statements){const table=/^CREATE\s+TABLE\s+([a-z_]+)/i.exec(statement)?.[1];if(!table)continue;
  const keys=[...statement.matchAll(/(?:PRIMARY KEY|UNIQUE KEY\s+[a-z0-9_]+)\(([^)]+)\)/ig)].map(m=>m[1].split(',').map(s=>s.trim()));
  if(JSON.stringify(keys.map(JSON.stringify).sort())!==JSON.stringify(paymentUniqueKeys[table].map(JSON.stringify).sort()))throw Error('PAYMENT_MIGRATION_UNIQUE_KEYS_UNEXPECTED');
  for(const m of statement.matchAll(/CONSTRAINT\s+([a-z0-9_]+)\s+FOREIGN KEY\(([^)]+)\) REFERENCES\s+([a-z_]+)\(([^)]+)\)([^,\n]*)/ig)){const columns=m[2].split(',').map(s=>s.trim()),targets=m[4].split(',').map(s=>s.trim());if(columns.length!==targets.length||m[5].trim())throw Error('PAYMENT_MIGRATION_FOREIGN_KEYS_UNEXPECTED');columns.forEach((columnName,i)=>sqlKeys.push({tableName:table,constraintName:m[1],position:i+1,columnName,parentTable:m[3],parentColumn:targets[i],sameSchema:1,deleteRule:'RESTRICT',updateRule:'RESTRICT'}));}
 }
 if(paymentForeignKeyProblems(sqlKeys).length)throw Error('PAYMENT_MIGRATION_FOREIGN_KEYS_UNEXPECTED');
 return {statements:7,tables,checks,checkTables,legacyBackfill:false};
}
export const paymentNullableColumns={payment_intents:['booking_id','product_order_id','bank_reference','paid_at'],payment_attempts:['response_code','transaction_status','callback_digest','provider_reference'],payment_confirmations:['attempt_id','operation_id','actor_user_id'],refund_obligations:[],refund_transactions:['provider_reference'],payment_audit:['actor_user_id']};
export const paymentStringLengths={
 payment_intents:{id:32,creation_operation_id:36,request_hash:64,method:20,status:24,environment:12,currency:3,bank_reference:64},
 payment_attempts:{id:32,intent_id:32,operation_id:36,txn_ref:100,currency:3,status:24,response_code:2,transaction_status:2,callback_digest:64,provider_reference:64},
 payment_confirmations:{id:32,intent_id:32,attempt_id:32,confirmation_key:128,operation_id:36,request_hash:64,method:20,environment:12,reference:100,evidence_hash:64},
 refund_obligations:{id:32,intent_id:32,confirmation_id:32,status:24,reason:40},refund_transactions:{id:32,obligation_id:32,operation_id:36,status:24,provider_reference:100},payment_audit:{intent_id:32,operation_key:128,event_type:40}};
const asciiFields={payment_intents:['id','creation_operation_id','request_hash','bank_reference'],payment_attempts:['id','intent_id','operation_id','txn_ref','callback_digest'],payment_confirmations:['id','intent_id','attempt_id','confirmation_key','operation_id','request_hash','evidence_hash'],refund_obligations:['id','intent_id','confirmation_id'],refund_transactions:['id','obligation_id','operation_id'],payment_audit:['intent_id','operation_key']};
const bigintSigned=v=>/^bigint(?:\(\d+\))?$/i.test(v||'');
export const paymentParentColumns={users:{role:['varchar','enum'],status:['varchar','enum']},bookings:{customer_id:['bigint'],status:['varchar','enum'],total_amount:['decimal']},product_orders:{customer_id:['bigint'],status:['varchar'],total_amount:['decimal']},payments:{booking_id:['bigint'],amount:['decimal'],method:['varchar','enum'],provider_ref:['varchar'],status:['varchar','enum'],paid_at:['datetime','timestamp']}};
const parents=Object.keys(paymentParentColumns);
/** Run only after independent QA host/port/UUID/datadir and resource guards. All statements are SELECT. */
export async function inspectPaymentMigration(executor,{migrationSql,legacySql}){
 const model=analyzePaymentMigration(migrationSql),legacyChecks=paymentSqlChecks(legacySql),names=[...ledgerTables,...parents],marks=names.map(()=>'?').join(',');
 const [version]=await executor.execute('SELECT VERSION() AS serverVersion');const serverVersion=version[0]?.serverVersion||'',v=/^(\d+)\.(\d+)\.(\d+)(?:[-.]|$)/.exec(serverVersion);
 if(!v||Number(v[1])<8||/mariadb/i.test(serverVersion)||(Number(v[1])===8&&Number(v[2])===0&&Number(v[3])<16))return {version:1,state:'BLOCKED_VERSION',readyToApply:false,readyAfterApply:false,serverVersion,problems:[{code:'MYSQL_CHECK_VERSION_UNSUPPORTED',target:'server'}],sqlWritesPerformed:false,ddlApprovalRequired:true};
 const [[tables],[columns],[indexes],[foreignKeys],[checks]]=await Promise.all([
  executor.execute('SELECT table_name AS tableName,engine AS engine FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('+marks+')',names),
  executor.execute('SELECT table_name AS tableName,column_name AS columnName,data_type AS dataType,column_type AS columnType,is_nullable AS nullable,character_maximum_length AS length,collation_name AS collation,datetime_precision AS datetimePrecision FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name IN ('+marks+')',names),
  executor.execute('SELECT table_name AS tableName,index_name AS indexName,column_name AS columnName,seq_in_index AS position,sub_part AS prefix FROM information_schema.statistics WHERE table_schema=DATABASE() AND non_unique=0 AND table_name IN ('+marks+')',names),
  executor.execute(paymentForeignKeyMetadataSql),
  executor.execute("SELECT t.table_name AS tableName,t.constraint_name AS name,t.enforced AS enforced,c.check_clause AS clause FROM information_schema.table_constraints t JOIN information_schema.check_constraints c ON c.constraint_schema=t.constraint_schema AND c.constraint_name=t.constraint_name WHERE t.constraint_schema=DATABASE() AND t.constraint_type='CHECK' AND t.table_name IN ('product_orders','payment_intents','payment_attempts','payment_confirmations','refund_obligations','refund_transactions','payment_audit')"),
 ]);
 const problems=[],warnings=[];const issue=(code,target)=>problems.push({code,target});
 const ver=/^(\d+)\.(\d+)\.(\d+)(?:[-.]|$)/.exec(version[0]?.serverVersion||'');if(!ver||Number(ver[1])<8||/mariadb/i.test(version[0]?.serverVersion)||(Number(ver[1])===8&&Number(ver[2])===0&&Number(ver[3])<16))issue('MYSQL_CHECK_VERSION_UNSUPPORTED','server');
 const column=(table,name)=>columns.find(c=>c.tableName===table&&c.columnName===name);
 for(const table of parents){if(tables.find(t=>t.tableName===table)?.engine!=='InnoDB')issue('DEPENDENCY_INNODB_REQUIRED',table);const id=column(table,'id');if(!id||id.dataType!=='bigint'||!bigintSigned(id.columnType)||id.nullable!=='NO')issue('DEPENDENCY_SIGNED_BIGINT_PK_REQUIRED',table+'.id');if(!indexes.some(x=>x.tableName===table&&x.indexName==='PRIMARY'&&x.columnName==='id'&&Number(x.position)===1&&!x.prefix)||indexes.filter(x=>x.tableName===table&&x.indexName==='PRIMARY').length!==1)issue('DEPENDENCY_PRIMARY_KEY_REQUIRED',table)}
 for(const [table,fields]of Object.entries(paymentParentColumns))for(const [name,types]of Object.entries(fields)){const c=column(table,name);if(!c||!types.includes(c.dataType))issue('DEPENDENCY_COLUMN_MISSING_OR_INCOMPATIBLE',table+'.'+name);}
 const method=column('product_orders','payment_method');if(!method||method.dataType!=='varchar'||Number(method.length)!==16||method.nullable!=='YES')issue('MIGRATION_004_COLUMN_REQUIRED','product_orders.payment_method');
 function check(name,expected){const matchesByName=checks.filter(c=>c.name===name),row=matchesByName.length===1?matchesByName[0]:null;let matches=false;try{matches=!!row&&row.tableName===(name==='chk_product_order_payment_method'?'product_orders':model.checkTables[name])&&row.enforced==='YES'&&canonicalPaymentCheck(row.clause)===expected}catch{ /* Unparseable metadata leaves matches=false and is rejected below. */ }if(!matches)issue('CHECK_DEFINITION_OR_ENFORCEMENT_MISMATCH',name)}
 check('chk_product_order_payment_method',legacyChecks.chk_product_order_payment_method);
 const present=tables.filter(t=>ledgerTables.includes(t.tableName)).map(t=>t.tableName),choice=column('product_orders','payment_choice');
 const otherLedgerMetadata=[...columns,...indexes,...foreignKeys,...checks].some(r=>ledgerTables.includes(r.tableName));
 let state='NOT_APPLIED';if(present.length===0&&!choice&&!otherLedgerMetadata){if(problems.length)state='DEPENDENCY_NOT_READY'}else if(present.length!==6||!choice){state='PARTIAL';issue('PARTIAL_MIGRATION_REQUIRES_REVIEW','008')}else{
  state='APPLIED';for(const [table,fields]of Object.entries(paymentSchemaColumns)){
   if(tables.find(t=>t.tableName===table)?.engine!=='InnoDB')issue('LEDGER_INNODB_REQUIRED',table);
   for(const c of columns.filter(c=>c.tableName===table))if(!Object.hasOwn(fields,c.columnName))issue('UNEXPECTED_COLUMN',table+'.'+c.columnName);
   for(const [name,type]of Object.entries(fields)){const c=column(table,name);if(!c||c.dataType!==type){issue('COLUMN_TYPE_MISMATCH',table+'.'+name);continue}if(c.nullable!==(paymentNullableColumns[table].includes(name)?'YES':'NO'))issue('COLUMN_NULLABILITY_MISMATCH',table+'.'+name);if(type==='bigint'&&!bigintSigned(c.columnType))issue('COLUMN_SIGN_MISMATCH',table+'.'+name);if(paymentStringLengths[table][name]&&Number(c.length)!==paymentStringLengths[table][name])issue('COLUMN_LENGTH_MISMATCH',table+'.'+name);if(asciiFields[table].includes(name)&&c.collation!=='ascii_bin')issue('IDENTIFIER_COLLATION_MISMATCH',table+'.'+name);if(type==='datetime'&&Number(c.datetimePrecision)!==3)issue('DATETIME_PRECISION_MISMATCH',table+'.'+name);}
   const groups=new Map();for(const row of indexes.filter(i=>i.tableName===table)){const items=groups.get(row.indexName)||[];items.push(row);groups.set(row.indexName,items)}
   for(const key of paymentUniqueKeys[table])if(![...groups.values()].some(rows=>rows.every(r=>r.prefix==null)&&JSON.stringify(rows.sort((a,b)=>a.position-b.position).map(r=>r.columnName))===JSON.stringify(key)))issue('UNIQUE_KEY_MISSING',table+':'+key.join(','));
   if(!groups.has('PRIMARY')||JSON.stringify(groups.get('PRIMARY').map(r=>r.columnName))!=='["id"]')issue('PRIMARY_KEY_MISMATCH',table);
   for(const [name,rows]of groups)if(!paymentUniqueKeys[table].some(key=>JSON.stringify(key)===JSON.stringify(rows.sort((a,b)=>a.position-b.position).map(r=>r.columnName))))issue('UNEXPECTED_UNIQUE_KEY',table+':'+name);
  }
  if(choice.dataType!=='varchar'||Number(choice.length)!==20||choice.nullable!=='YES')issue('PAYMENT_CHOICE_COLUMN_MISMATCH','product_orders.payment_choice');
  for(const problem of paymentForeignKeyProblems(foreignKeys))issue(problem.code,problem.target);
  for(const row of checks)if(ledgerTables.includes(row.tableName)&&!Object.hasOwn(model.checks,row.name))issue('UNEXPECTED_CHECK',row.tableName+':'+row.name);
  for(const [name,expected]of Object.entries(model.checks))check(name,expected);
  if(problems.length)state='INCOMPATIBLE';
 }
 return{version:1,state,readyToApply:state==='NOT_APPLIED'&&!problems.length,readyAfterApply:state==='APPLIED'&&!problems.length,serverVersion:version[0]?.serverVersion||null,presentTables:present,paymentChoicePresent:!!choice,problems,warnings,sqlWritesPerformed:false,ddlApprovalRequired:true};
}

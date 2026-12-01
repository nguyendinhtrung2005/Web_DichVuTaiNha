// Deployment/read-only checker. Never applies DDL, enables flags or mutates business data.
// Call only after host/port/UUID/datadir/resource attestation and independent 008/009 checks.
import {canonicalAdminCheck} from '../../shared/admin-schema.js';
export const fulfillmentTables=['product_fulfillments','product_fulfillment_commands','product_stock_operations'];
export const fulfillmentColumns={
 product_fulfillments:{product_order_id:'BIGINT NOT NULL',reservation_id:'BIGINT NOT NULL',status:"VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'PENDING'",revision:'BIGINT NOT NULL DEFAULT 1',active_operation_id:'CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL',completed_at:'DATETIME(3) NULL',cancelled_at:'DATETIME(3) NULL',created_at:'DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)',updated_at:'DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)'},
 product_fulfillment_commands:{operation_id:'CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL',product_order_id:'BIGINT NOT NULL',actor_user_id:'BIGINT NOT NULL',payment_confirmation_id:'CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL',action:'VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL',expected_revision:'BIGINT NOT NULL',request_hash:'BINARY(32) NOT NULL',state:"VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'PENDING'",reason:'VARCHAR(500) NOT NULL',result_json:'JSON NULL',error_code:'VARCHAR(80) NULL',created_at:'DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)',finished_at:'DATETIME(3) NULL'},
 product_stock_operations:{operation_id:'CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL',reservation_id:'BIGINT NOT NULL',actor_user_id:'BIGINT NOT NULL',action:'VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL',request_hash:'BINARY(32) NOT NULL',result_json:'JSON NOT NULL',occurred_at:'DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)'},
};
export const fulfillmentIndexes={
 product_fulfillments:{PRIMARY:[true,['product_order_id']],uq_product_fulfillment_reservation:[true,['reservation_id']],ix_product_fulfillment_active:[false,['product_order_id','active_operation_id']]},
 product_fulfillment_commands:{PRIMARY:[true,['operation_id']],uq_product_fulfillment_order_operation:[true,['product_order_id','operation_id']],ix_product_fulfillment_actor:[false,['actor_user_id']],ix_product_fulfillment_confirmation:[false,['payment_confirmation_id']],ix_product_fulfillment_pending:[false,['state','created_at','operation_id']]},
 product_stock_operations:{PRIMARY:[true,['operation_id']],uq_product_stock_terminal_reservation:[true,['reservation_id']],ix_product_stock_operation_actor:[false,['actor_user_id']]},
};
export const fulfillmentForeignKeys={
 fk_product_fulfillment_order:['product_fulfillments',['product_order_id'],'product_orders',['id']],
 fk_product_fulfillment_reservation:['product_fulfillments',['reservation_id'],'product_stock_reservations',['id']],
 fk_product_fulfillment_command_order:['product_fulfillment_commands',['product_order_id'],'product_fulfillments',['product_order_id']],
 fk_product_fulfillment_command_actor:['product_fulfillment_commands',['actor_user_id'],'users',['id']],
 fk_product_fulfillment_payment_confirmation:['product_fulfillment_commands',['payment_confirmation_id'],'payment_confirmations',['id']],
 fk_product_stock_operation_reservation:['product_stock_operations',['reservation_id'],'product_stock_reservations',['id']],
 fk_product_stock_operation_actor:['product_stock_operations',['actor_user_id'],'users',['id']],
 fk_product_fulfillment_active_command:['product_fulfillments',['product_order_id','active_operation_id'],'product_fulfillment_commands',['product_order_id','operation_id']],
};
export const fulfillmentChecks={
 chk_product_fulfillment_status:['product_fulfillments',"status IN('PENDING','COMPLETED','CANCELLED')"],
 chk_product_fulfillment_revision:['product_fulfillments','revision>=1 AND revision<=9007199254740991'],
 chk_product_fulfillment_lifecycle:['product_fulfillments',"(status='PENDING' AND completed_at IS NULL AND cancelled_at IS NULL) OR(status='COMPLETED' AND completed_at IS NOT NULL AND cancelled_at IS NULL AND active_operation_id IS NULL) OR(status='CANCELLED' AND cancelled_at IS NOT NULL AND completed_at IS NULL AND active_operation_id IS NULL)"],
 chk_product_fulfillment_command_action:['product_fulfillment_commands',"action IN('COMPLETED','CANCELLED')"],
 chk_product_fulfillment_command_revision:['product_fulfillment_commands','expected_revision>=1 AND expected_revision<=9007199254740991'],
 chk_product_fulfillment_command_state:['product_fulfillment_commands',"state IN('PENDING','COMMITTED','FAILED')"],
 chk_product_fulfillment_command_reason:['product_fulfillment_commands','CHAR_LENGTH(TRIM(reason))>=3'],
 chk_product_fulfillment_command_receipt:['product_fulfillment_commands',"(action='COMPLETED' AND payment_confirmation_id IS NOT NULL) OR(action='CANCELLED' AND payment_confirmation_id IS NULL)"],
 chk_product_fulfillment_command_lifecycle:['product_fulfillment_commands',"(state='PENDING' AND result_json IS NULL AND error_code IS NULL AND finished_at IS NULL) OR(state='COMMITTED' AND result_json IS NOT NULL AND JSON_TYPE(result_json)='OBJECT' AND error_code IS NULL AND finished_at IS NOT NULL) OR(state='FAILED' AND result_json IS NULL AND error_code IS NOT NULL AND finished_at IS NOT NULL)"],
 chk_product_stock_operation_action:['product_stock_operations',"action IN('COMPLETED','CANCELLED')"],
 chk_product_stock_operation_result:['product_stock_operations',"JSON_TYPE(result_json)='OBJECT'"],
 chk_product_stock_status:['product_stock_reservations',"status IN('RESERVED','RELEASED','CONSUMED')"],
 chk_product_inventory_available_v1:['product_inventory','quantity>=0 AND reserved_quantity>=0 AND reserved_quantity<=quantity'],
};
export const oldReservationCheck="status IN('RESERVED','RELEASED')";
const rejected=()=>{throw Object.assign(Error('PRODUCT_FULFILLMENT_SQL_REJECTED'),{code:'PRODUCT_FULFILLMENT_SQL_REJECTED'})};
const compact=value=>value.replace(/'[^']*'|\s+|[A-Za-z_][A-Za-z0-9_]*/g,t=>t.startsWith("'")?t:/^\s/.test(t)?' ':t.toLowerCase()).replace(/\s*([(),])\s*/g,'$1').trim();
function splitTop(text,delimiter){let quote=null,depth=0,start=0;const parts=[];for(let i=0;i<text.length;i++){const c=text[i];if(quote){if(c==='\\'){rejected()}if(c===quote){if(text[i+1]===quote)i++;else quote=null;}continue;}if(c==="'"||c==='`'){quote=c;continue}if(c==='(')depth++;if(c===')'&&--depth<0)rejected();if(c===delimiter&&depth===0){parts.push(text.slice(start,i).trim());start=i+1;}}if(quote||depth!==0)rejected();const last=text.slice(start).trim();if(last)parts.push(last);return parts;}
function readConstraint(fragment,table,foreignKeys,checks){
 const m=/^CONSTRAINT\s+([a-z_][a-z0-9_]*)\s+([\s\S]+)$/i.exec(fragment);if(!m)rejected();const name=m[1],clause=m[2];
 const fk=/^FOREIGN KEY\s*\(([^)]+)\)\s+REFERENCES\s+([a-z_][a-z0-9_]*)\s*\(([^)]+)\)\s*$/i.exec(clause);
 if(fk){if(foreignKeys[name])rejected();foreignKeys[name]=[table,fk[1].split(',').map(x=>x.trim()),fk[2],fk[3].split(',').map(x=>x.trim())];return;}
 const check=/^CHECK\s*\(([\s\S]*)\)$/i.exec(clause);if(!check||checks[name])rejected();checks[name]=[table,canonicalAdminCheck(check[1])];
}
/** Narrow allowlist for exactly this migration, not a general SQL parser/executor. */
export function analyzeProductFulfillmentMigration(sql){
 if(typeof sql!=='string')rejected();const clean=sql.replace(/^\s*--.*$/gm,'');if(/--|\/\*|\*\/|#/.test(clean))rejected();const statements=splitTop(clean,';');if(statements.length!==6)rejected();const tables=[],foreignKeys={},checks={};
 for(let index=0;index<3;index++){
  const m=/^CREATE TABLE\s+([a-z_][a-z0-9_]*)\s*\(([\s\S]+)\)\s*ENGINE\s*=\s*InnoDB\s+DEFAULT CHARSET\s*=\s*utf8mb4\s+COLLATE\s*=\s*utf8mb4_unicode_ci$/i.exec(statements[index]);if(!m||m[1]!==fulfillmentTables[index])rejected();const table=m[1],columns={},indexes={};tables.push(table);
  for(const fragment of splitTop(m[2],',')){
   if(/^CONSTRAINT\s/i.test(fragment)){readConstraint(fragment,table,foreignKeys,checks);continue;}
   const key=/^(PRIMARY KEY|UNIQUE KEY\s+([a-z_][a-z0-9_]*)|KEY\s+([a-z_][a-z0-9_]*))\s*\(([^)]+)\)$/i.exec(fragment);
   if(key){const name=key[2]??key[3]??'PRIMARY';if(indexes[name])rejected();indexes[name]=[name==='PRIMARY'||!!key[2],key[4].split(',').map(x=>x.trim())];continue;}
   const column=/^([a-z_][a-z0-9_]*)\s+([\s\S]+)$/i.exec(fragment);if(!column||columns[column[1]])rejected();columns[column[1]]=column[2];
  }
  if(JSON.stringify(Object.keys(columns))!==JSON.stringify(Object.keys(fulfillmentColumns[table])))rejected();for(const [name,expected]of Object.entries(fulfillmentColumns[table]))if(compact(columns[name])!==compact(expected))rejected();
  if(JSON.stringify(indexes)!==JSON.stringify(fulfillmentIndexes[table]))rejected();
 }
 const active=/^ALTER TABLE product_fulfillments\s+ADD\s+(CONSTRAINT[\s\S]+)$/i.exec(statements[3]);if(!active)rejected();readConstraint(active[1],'product_fulfillments',foreignKeys,checks);
 const reservation=/^ALTER TABLE product_stock_reservations\s+DROP CHECK chk_product_stock_status\s*,\s*ADD\s+(CONSTRAINT[\s\S]+)$/i.exec(statements[4]);if(!reservation)rejected();readConstraint(reservation[1],'product_stock_reservations',foreignKeys,checks);
 const inventory=/^ALTER TABLE product_inventory\s+ADD\s+(CONSTRAINT[\s\S]+)$/i.exec(statements[5]);if(!inventory)rejected();readConstraint(inventory[1],'product_inventory',foreignKeys,checks);
 if(Object.keys(foreignKeys).length!==8||Object.keys(checks).length!==13)rejected();for(const[name,expected]of Object.entries(fulfillmentForeignKeys))if(JSON.stringify(foreignKeys[name])!==JSON.stringify(expected))rejected();for(const[name,[table,clause]]of Object.entries(fulfillmentChecks))if(checks[name]?.[0]!==table||checks[name]?.[1]!==canonicalAdminCheck(clause))rejected();
 return{statements:6,tables,columns:Object.values(fulfillmentColumns).reduce((n,t)=>n+Object.keys(t).length,0),indexes:11,foreignKeys:8,checkDefinitions:13,netNewChecks:12,idempotent:false,legacyBackfill:false,destructiveDataStatements:false};
}
const parents=['product_orders','product_stock_reservations','product_inventory','users','payment_confirmations'];
const names=[...parents,...fulfillmentTables],marks=names.map(()=>'?').join(',');
const sql={
 tables:'SELECT TABLE_NAME AS tableName,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('+marks+')',
 columns:'SELECT TABLE_NAME AS tableName,COLUMN_NAME AS columnName,ORDINAL_POSITION AS position,COLUMN_TYPE AS columnType,IS_NULLABLE AS nullable,COLUMN_DEFAULT AS defaultValue,EXTRA AS extra,GENERATION_EXPRESSION AS generationExpression,CHARACTER_SET_NAME AS charset,COLLATION_NAME AS collation,DATETIME_PRECISION AS datetimePrecision FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('+marks+')',
 indexes:'SELECT TABLE_NAME AS tableName,INDEX_NAME AS indexName,COLUMN_NAME AS columnName,SEQ_IN_INDEX AS position,NON_UNIQUE AS nonUnique,SUB_PART AS prefix,INDEX_TYPE AS indexType,IS_VISIBLE AS visible,EXPRESSION AS expression FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('+marks+')',
 foreignKeys:'SELECT k.TABLE_NAME AS tableName,k.CONSTRAINT_NAME AS name,k.COLUMN_NAME AS columnName,k.ORDINAL_POSITION AS position,k.REFERENCED_TABLE_NAME AS parentTable,k.REFERENCED_COLUMN_NAME AS parentColumn,(k.REFERENCED_TABLE_SCHEMA=DATABASE()) AS sameSchema,r.UPDATE_RULE AS updateRule,r.DELETE_RULE AS deleteRule FROM information_schema.KEY_COLUMN_USAGE k JOIN information_schema.REFERENTIAL_CONSTRAINTS r ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME AND r.TABLE_NAME=k.TABLE_NAME WHERE k.TABLE_SCHEMA=DATABASE() AND k.TABLE_NAME IN ('+marks+') AND k.REFERENCED_TABLE_NAME IS NOT NULL',
 checks:"SELECT t.TABLE_NAME AS tableName,t.CONSTRAINT_NAME AS name,t.ENFORCED AS enforced,c.CHECK_CLAUSE AS clause FROM information_schema.TABLE_CONSTRAINTS t JOIN information_schema.CHECK_CONSTRAINTS c ON c.CONSTRAINT_SCHEMA=t.CONSTRAINT_SCHEMA AND c.CONSTRAINT_NAME=t.CONSTRAINT_NAME WHERE t.TABLE_SCHEMA=DATABASE() AND t.CONSTRAINT_TYPE='CHECK' AND t.TABLE_NAME IN ("+marks+')',
};
const signedBigInt=x=>/^bigint(?:\(\d+\))?$/i.test(x??'');
function expectedColumn(ddl){const type=/^(BIGINT|JSON|DATETIME\(3\)|(?:VAR)?CHAR\(\d+\)|BINARY\(32\))(?=\s|$)/i.exec(ddl)?.[1].toLowerCase();const string=/^(?:var)?char/.test(type??'');const literal=/\bDEFAULT\s+'([^']+)'/i.exec(ddl);return{type,nullable:/NOT NULL/.test(ddl)?'NO':'YES',defaultValue:literal?literal[1]:/DEFAULT 1(?:\s|$)/.test(ddl)?'1':/DEFAULT CURRENT_TIMESTAMP\(3\)/.test(ddl)?'current_timestamp(3)':null,charset:string?(/CHARACTER SET ascii/.test(ddl)?'ascii':'utf8mb4'):null,collation:string?(/COLLATE ascii_bin/.test(ddl)?'ascii_bin':'utf8mb4_unicode_ci'):null,extra:/ON UPDATE/.test(ddl)?'on update current_timestamp(3)':''};}
/** SELECT-only. APPLIED requires the complete model; PARTIAL must never trigger a rerun. */
export async function inspectProductFulfillmentSchema(executor,{migrationSql}={}){
 const model=analyzeProductFulfillmentMigration(migrationSql);const problems=[],add=(code,target)=>problems.push({code,target});let data,version;
 try{const [v]=await executor.execute('SELECT VERSION() AS serverVersion');version=v[0]?.serverVersion??'';const m=/^(\d+)\.(\d+)\.(\d+)(?:[-.]|$)/.exec(version);if(!m||/mariadb/i.test(version)||Number(m[1])<8||(Number(m[1])===8&&Number(m[2])===0&&Number(m[3])<16))return{state:'BLOCKED_VERSION',readyToApplySchemaOnly:false,sqlWritesPerformed:false,serverVersion:version,problems:[{code:'MYSQL_ENFORCED_CHECK_REQUIRED',target:'server'}]};
  data=Object.fromEntries(await Promise.all(Object.entries(sql).map(async([k,s])=>{try{return[k,(await executor.execute(s,names))[0]]}catch(error){error.checkerQuery=k;throw error}})));
 }catch(error){return{state:'BLOCKED_METADATA_READ',readyToApplySchemaOnly:false,sqlWritesPerformed:false,problems:[{code:'METADATA_READ_FAILED',target:error.checkerQuery??'version',mysqlCode:typeof error.code==='string'&&/^[A-Z0-9_]+$/.test(error.code)?error.code:'METADATA_QUERY_FAILED'}]};}
 const{tables,columns,indexes,foreignKeys,checks}=data,col=(t,n)=>columns.find(c=>c.tableName===t&&c.columnName===n);
 function indexMatches(table,name,unique,expected){const rows=indexes.filter(r=>r.tableName===table&&r.indexName===name).sort((a,b)=>Number(a.position)-Number(b.position));return rows.length===expected.length&&rows.every((r,i)=>r.columnName===expected[i]&&Number(r.position)===i+1&&Number(r.nonUnique)===(unique?0:1)&&r.prefix==null&&r.expression==null&&r.indexType==='BTREE'&&r.visible==='YES');}
 for(const table of parents){if(tables.filter(t=>t.tableName===table&&t.engine==='InnoDB').length!==1)add('PARENT_INNODB_REQUIRED',table);const c=col(table,'id');if(!c||c.nullable!=='NO'||(table==='payment_confirmations'?c.columnType!=='char(32)'||c.charset!=='ascii'||c.collation!=='ascii_bin':!signedBigInt(c.columnType)))add('PARENT_PK_TYPE_MISMATCH',table+'.id');if(!indexMatches(table,'PRIMARY',true,['id']))add('PARENT_PRIMARY_KEY_REQUIRED',table);}
 for(const[table,column,type]of[['product_orders','customer_id','bigint'],['product_orders','status','varchar(20)'],['product_orders','total_amount','decimal(12,2)'],['product_stock_reservations','customer_id','bigint'],['product_stock_reservations','operation_key','varchar(100)'],['product_stock_reservations','items_snapshot','json'],['product_stock_reservations','status','varchar(20)'],['product_inventory','product_id','bigint'],['product_inventory','quantity','int'],['product_inventory','reserved_quantity','int']]){const c=col(table,column);if(!c||(type==='bigint'?!signedBigInt(c.columnType):String(c.columnType).replace(/^int\(\d+\)$/,'int')!==type))add('PARENT_COLUMN_TYPE_MISMATCH',table+'.'+column);}
 if(!indexMatches('product_stock_reservations','uq_product_stock_operation',true,['operation_key']))add('RESERVATION_IDEMPOTENCY_KEY_REQUIRED','product_stock_reservations');
 if(!indexMatches('product_inventory','uq_pinv_product',true,['product_id']))add('INVENTORY_ONE_ROW_PER_PRODUCT_REQUIRED','product_inventory');
 const parentProblems=problems.length;
 function checkMatches(name,table,expected){const rows=checks.filter(c=>c.name===name);try{return rows.length===1&&rows[0].tableName===table&&rows[0].enforced==='YES'&&canonicalAdminCheck(rows[0].clause)===canonicalAdminCheck(expected)}catch{return false;}}
 const present=tables.filter(t=>fulfillmentTables.includes(t.tableName)).map(t=>t.tableName).sort(),inventoryChanged=checks.some(c=>c.name==='chk_product_inventory_available_v1'),oldStock=checkMatches('chk_product_stock_status','product_stock_reservations',oldReservationCheck);
 const anyNewMetadata=[...columns,...indexes,...foreignKeys,...checks].some(r=>fulfillmentTables.includes(r.tableName));
 if(!present.length&&!anyNewMetadata&&!inventoryChanged&&oldStock)return{state:parentProblems?'DEPENDENCY_NOT_READY':'NOT_APPLIED',readyToApplySchemaOnly:!parentProblems,readyAfterApply:false,serverVersion:version,presentTables:[],problems,sqlWritesPerformed:false,ddlApprovalRequired:true,dataPreflightRequired:true,independentMigrationProofRequired:['008','009'],model};
 for(const table of fulfillmentTables){if(tables.filter(t=>t.tableName===table&&t.engine==='InnoDB').length!==1)add('NEW_TABLE_MISSING_OR_ENGINE_MISMATCH',table);const observed=columns.filter(c=>c.tableName===table).sort((a,b)=>Number(a.position)-Number(b.position)),expected=Object.entries(fulfillmentColumns[table]);if(observed.length!==expected.length)add('COLUMN_SET_MISMATCH',table);for(let i=0;i<expected.length;i++){const[name,ddl]=expected[i],c=col(table,name),want=expectedColumn(ddl);if(!c){add('COLUMN_MISSING',table+'.'+name);continue;}const actualType=String(c.columnType).replace(/^bigint\(\d+\)$/,'bigint');if(actualType!==want.type||c.nullable!==want.nullable||Number(c.position)!==i+1||c.charset!==want.charset||c.collation!==want.collation||c.generationExpression)add('COLUMN_TYPE_NULLABILITY_CHARSET_OR_ORDER_MISMATCH',table+'.'+name);const defaultValue=c.defaultValue==null?null:/^current_timestamp/i.test(String(c.defaultValue))?String(c.defaultValue).toLowerCase():String(c.defaultValue);if(defaultValue!==want.defaultValue||String(c.extra??'').toLowerCase().replace(/default_generated/g,'').trim()!==want.extra||want.type==='datetime(3)'&&Number(c.datetimePrecision)!==3)add('COLUMN_DEFAULT_OR_TIMESTAMP_MISMATCH',table+'.'+name);}
  for(const[name,[unique,cols]]of Object.entries(fulfillmentIndexes[table]))if(!indexMatches(table,name,unique,cols))add('INDEX_DEFINITION_MISMATCH',table+'.'+name);for(const name of new Set(indexes.filter(r=>r.tableName===table).map(r=>r.indexName)))if(!fulfillmentIndexes[table][name])add('UNEXPECTED_INDEX',table+'.'+name);
 }
 for(const[name,[table,cols,parent,target]]of Object.entries(fulfillmentForeignKeys)){const rows=foreignKeys.filter(k=>k.name===name).sort((a,b)=>Number(a.position)-Number(b.position));if(rows.length!==cols.length||rows.some((r,i)=>r.tableName!==table||r.columnName!==cols[i]||r.parentTable!==parent||r.parentColumn!==target[i]||Number(r.position)!==i+1||Number(r.sameSchema)!==1||!['RESTRICT','NO ACTION'].includes(r.deleteRule)||!['RESTRICT','NO ACTION'].includes(r.updateRule)))add('FOREIGN_KEY_DEFINITION_MISMATCH',name);}
 for(const row of foreignKeys)if(fulfillmentTables.includes(row.tableName)&&!fulfillmentForeignKeys[row.name])add('UNEXPECTED_FOREIGN_KEY',row.name);
 for(const[name,[table,clause]]of Object.entries(fulfillmentChecks))if(!checkMatches(name,table,clause))add('CHECK_DEFINITION_OR_ENFORCEMENT_MISMATCH',name);
 for(const row of checks)if(fulfillmentTables.includes(row.tableName)&&!fulfillmentChecks[row.name])add('UNEXPECTED_CHECK',row.name);
 return{state:problems.length?'PARTIAL':'APPLIED',readyToApplySchemaOnly:false,readyAfterApply:!problems.length,serverVersion:version,presentTables:present,problems,sqlWritesPerformed:false,ddlApprovalRequired:true,nonIdempotent:true,dataPreflightRequired:true,independentMigrationProofRequired:['008','009'],model};
}

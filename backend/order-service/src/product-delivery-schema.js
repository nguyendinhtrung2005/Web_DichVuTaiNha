// Read-only readiness checker for the versioned Staff product-delivery migration.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {HttpError} from '../../shared/http.js';
export const productDeliverySqlSHA256='04077d7d719bb713e19f7c4884deee3ee19eb6c4f9a51d0820c5ed752e5d3e21';
const invalid=()=>{throw new HttpError(503,'PRODUCT_DELIVERY_SCHEMA_UNPROVEN','Schema giao sản phẩm chưa được xác minh.')};
const qname=x=>typeof x==='string'&&/^[a-z][a-z0-9_]*$/.test(x);
export function canonicalDeliveryExpression(input){
 if(typeof input!=='string'||!input||input.length>16000)invalid();
 const re=/\s+|\\'(?:[^'\\]|\\.)*?\\'|'(?:''|[^'])*'|\x60(?:\x60\x60|[^\x60])+\x60|>=|<=|<>|!=|[=><()+,\-]|[a-z_][a-z0-9_]*|\d+/iy;
 const t=[];let at=0,m;
 while(at<input.length){re.lastIndex=at;m=re.exec(input);if(!m)invalid();at=re.lastIndex;const x=m[0];if(/^\s+$/.test(x))continue;
  if(x.startsWith("\\'"))t.push(['str',x.slice(2,-2)]);
  else if(x.startsWith("'"))t.push(['str',x.slice(1,-1).replaceAll("''","'")]);
  else if(x.charCodeAt(0)===96)t.push(['word',x.slice(1,-1).replaceAll(String.fromCharCode(96).repeat(2),String.fromCharCode(96)).toLowerCase()]);
  else if(/^\d+$/.test(x))t.push(['num',BigInt(x).toString()]);
  else t.push([/^[a-z_]/i.test(x)?'word':'sym',x.toLowerCase()]);
 }
 let i=0;const is=x=>t[i]?.[1]===x,take=x=>{if(!is(x))invalid();i++};
 function atom(){
  if(is('(')){i++;const x=or();take(')');return x}
  if(is('case')){i++;take('when');const c=or();take('then');const a=or();take('else');const b=or();take('end');return['case',c,a,b]}
  if(is('cast')){i++;take('(');const arg=or();take('as');take('char');if(is('charset')){i++;if(!['utf8mb4','utf8mb3','ascii','latin1'].some(is))invalid();i++}take(')');return['cast-char',arg]}
  if(['json_type','trim','char_length','coalesce','json_extract','json_unquote','json_contains_path','lower','hex'].some(is)){const name=t[i++][1];take('(');const args=[or()];while(is(',')){i++;args.push(or())}take(')');if(name==='coalesce'?args.length<2:name==='json_extract'?args.length!==2:name==='json_contains_path'?args.length<3:args.length!==1)invalid();return['call',name,args]}
  if(t[i]?.[0]==='word'&&/^_(?:utf8mb4|utf8mb3|utf8|ascii|latin1)$/.test(t[i][1])&&t[i+1]?.[0]==='str')i++;
  const x=t[i++];if(!x||!['word','str','num'].includes(x[0]))invalid();return x;
 }
 function sum(){let x=atom();while(is('+')||is('-')){const op=t[i++][1];x=[op,x,atom()]}return x}
 function compare(){const x=sum();if(is('is')){i++;const not=is('not');if(not)i++;take('null');return['isnull',x,not]}
  const notIn=is('not')&&t[i+1]?.[1]==='in';if(notIn)i++;
  if(is('in')){i++;take('(');const v=[sum()];while(is(',')){i++;v.push(sum())}take(')');return[notIn?'not-in':'in',x,v.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]}
  if(t[i]?.[0]==='sym'&&['=','>','<','>=','<=','<>','!='].includes(t[i][1])){const op=t[i++][1];return[op==='!='?'<>':op,x,sum()]}return x;
 }
 function combine(op,next){const values=[next()];while(is(op)){i++;values.push(next())}if(values.length===1)return values[0];return[op,...values.flatMap(v=>v[0]===op?v.slice(1):[v]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]}
 const and=()=>combine('and',compare);function or(){return combine('or',and)}
 const tree=or();if(i!==t.length)invalid();return JSON.stringify(tree);
}
function definitions(body){
 let depth=0,quote=null,start=0;const out=[];
 for(let i=0;i<body.length;i++){const c=body[i];if(quote){if(c===quote){if(body[i+1]===quote)i++;else quote=null}continue}if(c==="'"||c.charCodeAt(0)===96){quote=c;continue}if(c==='(')depth++;if(c===')')depth--;if(depth<0)invalid();if(c===','&&depth===0){out.push(body.slice(start,i).trim());start=i+1}}
 if(depth||quote)invalid();out.push(body.slice(start).trim());return out;
}
export function productDeliverySchemaModel(sql){
 if(typeof sql!=='string'||createHash('sha256').update(sql).digest('hex')!==productDeliverySqlSHA256)invalid();
 const model={tables:[],columns:[],indexes:[],foreignKeys:[],checks:[]};
 const text=sql.replace(/--[^\r\n]*/g,'');const re=/CREATE TABLE ([a-z_]+)\s*\(([\s\S]+?)\)\s*ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;/gi;let m;
 while((m=re.exec(text))){
  const tableName=m[1];model.tables.push({tableName,engine:'InnoDB',tableCollation:'utf8mb4_unicode_ci'});
  for(const part of definitions(m[2])){
   let x;
   if((x=/^(PRIMARY KEY|UNIQUE KEY ([a-z0-9_]+)|KEY ([a-z0-9_]+))\s*\(([^)]+)\)$/i.exec(part))){const name=x[1].toUpperCase()==='PRIMARY KEY'?'PRIMARY':x[2]??x[3];x[4].split(',').map(v=>v.trim()).forEach((columnName,j)=>{if(!qname(columnName))invalid();model.indexes.push({tableName,indexName:name,columnName,position:j+1,nonUnique:x[3]?1:0})});continue}
   if((x=/^CONSTRAINT ([a-z0-9_]+) FOREIGN KEY\s*\(([^)]+)\) REFERENCES ([a-z0-9_]+)\s*\(([^)]+)\)$/i.exec(part))){const cols=x[2].split(',').map(v=>v.trim()),parents=x[4].split(',').map(v=>v.trim());if(cols.length!==parents.length)invalid();cols.forEach((columnName,j)=>model.foreignKeys.push({name:x[1],tableName,columnName,parentTable:x[3],parentColumn:parents[j],position:j+1,sameSchema:1,deleteRule:'RESTRICT',updateRule:'RESTRICT'}));continue}
   if((x=/^CONSTRAINT ([a-z0-9_]+) CHECK\s*\(([\s\S]+)\)$/i.exec(part))){canonicalDeliveryExpression(x[2]);model.checks.push({name:x[1],tableName,clause:x[2],enforced:'YES'});continue}
   x=/^([a-z0-9_]+)\s+(BIGINT|SMALLINT(?: UNSIGNED)?|VARCHAR\(\d+\)|CHAR\(\d+\)|BINARY\(\d+\)|DATETIME\(3\)|JSON)([\s\S]*)$/i.exec(part);if(!x)invalid();
   const [,columnName,rawType,tail]=x;let defaultValue=null;const def=/\bDEFAULT\s+('(?:[^']|'')*'|CURRENT_TIMESTAMP\(3\)|\d+)/i.exec(tail);if(def)defaultValue=def[1].startsWith("'")?def[1].slice(1,-1):def[1].toLowerCase();
   const gen=/GENERATED ALWAYS AS \(([\s\S]+)\) STORED/i.exec(tail);
   model.columns.push({tableName,columnName,columnType:rawType.toLowerCase(),isNullable:/NOT NULL/i.test(tail)?'NO':'YES',defaultValue,extra:gen?'STORED GENERATED':/AUTO_INCREMENT/i.test(tail)?'auto_increment':/ON UPDATE CURRENT_TIMESTAMP\(3\)/i.test(tail)?'on update current_timestamp(3)':'',generationExpression:gen?.[1]??'',characterSetName:/CHARACTER SET ascii/i.test(tail)?'ascii':/^(?:var)?char/i.test(rawType)?'utf8mb4':null,collationName:/COLLATE ascii_bin/i.test(tail)?'ascii_bin':/^(?:var)?char/i.test(rawType)?'utf8mb4_unicode_ci':null,datetimePrecision:rawType.toLowerCase()==='datetime(3)'?3:null});
  }
 }
 if(model.tables.length!==3||model.columns.length!==32||new Set(model.indexes.map(x=>x.tableName+'.'+x.indexName)).size!==11||model.foreignKeys.length!==10||model.checks.length!==14)invalid();
 return model;
}
export function evaluateProductDeliverySchema(snapshot,{migrationSql}){
 const expected=productDeliverySchemaModel(migrationSql),problems=[];
 const add=(code,object)=>problems.push({code,object});
 if(!snapshot||!['tables','columns','indexes','foreignKeys','checks'].every(k=>Array.isArray(snapshot[k])))return{state:'PARTIAL',problems:[{code:'METADATA_UNKNOWN'}],sqlWritesPerformed:false};
 // CHECK constraints are enforced by MySQL from 8.0.16. Reject older MySQL
 // and non-MySQL servers instead of pinning the schema to one patch release.
 const version=String(snapshot.serverVersion);
 const mysql=/^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(version);
 if(!mysql||Number(mysql[1])!==8||Number(mysql[2])!==0||Number(mysql[3])<16)add('SERVER_VERSION_UNPROVEN','server');
 const names=expected.tables.map(x=>x.tableName),actual=snapshot.tables.filter(x=>names.includes(x.tableName));
 if(!actual.length){if(snapshot.columns.length||snapshot.indexes.length||snapshot.foreignKeys.length||snapshot.checks.length)add('ORPHAN_METADATA','schema');return{state:problems.length?'PARTIAL':'NOT_APPLIED',problems,sqlWritesPerformed:false}}
 if(actual.length!==3)add('TABLE_SET_PARTIAL','schema');
 for(const t of expected.tables){const rows=actual.filter(x=>x.tableName===t.tableName);if(rows.length!==1||rows[0].engine!==t.engine||rows[0].tableCollation!==t.tableCollation)add('TABLE_DEFINITION_MISMATCH',t.tableName)}
 for(const want of expected.columns){
  const rows=snapshot.columns.filter(x=>x.tableName===want.tableName&&x.columnName===want.columnName),a=rows[0],name=want.tableName+'.'+want.columnName;
  if(rows.length!==1){add('COLUMN_MISSING_OR_DUPLICATE',name);continue}
  const normalizeDefault=x=>x===null?null:/^current_timestamp(?:\(3\))?$/i.test(String(x))?'current_timestamp(3)':String(x);
  if(String(a.columnType).toLowerCase()!==want.columnType||a.isNullable!==want.isNullable||normalizeDefault(a.defaultValue)!==normalizeDefault(want.defaultValue)||String(a.extra??'').toLowerCase().replace(/default_generated/g,'').trim()!==want.extra.toLowerCase())add('COLUMN_DEFINITION_MISMATCH',name);
  if(want.characterSetName&&(a.characterSetName!==want.characterSetName||a.collationName!==want.collationName))add('COLUMN_COLLATION_MISMATCH',name);
  if(want.datetimePrecision!==null&&Number(a.datetimePrecision)!==3)add('COLUMN_PRECISION_MISMATCH',name);
  if(!Object.hasOwn(a,'generationExpression'))add('GENERATED_METADATA_UNKNOWN',name);
  else if(want.generationExpression){try{if(canonicalDeliveryExpression(a.generationExpression)!==canonicalDeliveryExpression(want.generationExpression))add('GENERATED_EXPRESSION_MISMATCH',name)}catch{add('GENERATED_EXPRESSION_MISMATCH',name)}}
  else if(a.generationExpression!==''&&a.generationExpression!==null)add('UNEXPECTED_GENERATED_EXPRESSION',name);
 }
 if(snapshot.columns.length!==expected.columns.length)add('COLUMN_SET_MISMATCH','schema');
 const eqIndex=(a,b)=>a.tableName===b.tableName&&a.indexName===b.indexName&&a.columnName===b.columnName&&Number(a.position)===b.position&&Number(a.nonUnique)===b.nonUnique;
 if(snapshot.indexes.length!==expected.indexes.length||expected.indexes.some(x=>snapshot.indexes.filter(y=>eqIndex(y,x)).length!==1))add('INDEX_DEFINITION_MISMATCH','schema');
 const eqFK=(a,b)=>a.name===b.name&&a.tableName===b.tableName&&a.columnName===b.columnName&&a.parentTable===b.parentTable&&a.parentColumn===b.parentColumn&&Number(a.position)===b.position&&Number(a.sameSchema)===1&&['RESTRICT','NO ACTION'].includes(a.deleteRule)&&['RESTRICT','NO ACTION'].includes(a.updateRule);
 if(snapshot.foreignKeys.length!==expected.foreignKeys.length||expected.foreignKeys.some(x=>snapshot.foreignKeys.filter(y=>eqFK(y,x)).length!==1))add('FOREIGN_KEY_DEFINITION_MISMATCH','schema');
 for(const x of expected.checks){const rows=snapshot.checks.filter(y=>y.name===x.name&&y.tableName===x.tableName);try{if(rows.length!==1||rows[0].enforced!=='YES'||canonicalDeliveryExpression(rows[0].clause)!==canonicalDeliveryExpression(x.clause))add('CHECK_DEFINITION_MISMATCH',x.name)}catch{add('CHECK_DEFINITION_MISMATCH',x.name)}}
 if(snapshot.checks.length!==expected.checks.length)add('CHECK_SET_MISMATCH','schema');
 return{state:problems.length?'PARTIAL':'APPLIED',problems,sqlWritesPerformed:false,approvalRequired:true};
}
export async function inspectProductDeliverySchema(pool,{migrationSql=readFileSync(new URL('../migrations/011_product_staff_delivery.sql',import.meta.url),'utf8')}={}){
 const model=productDeliverySchemaModel(migrationSql),names=model.tables.map(x=>x.tableName),marks=names.map(()=>'?').join(',');
 const [[version]]=await pool.execute('SELECT VERSION() AS version');
 const [tables]=await pool.execute('SELECT TABLE_NAME AS tableName,ENGINE AS engine,TABLE_COLLATION AS tableCollation FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('+marks+')',names);
 const [columns]=await pool.execute('SELECT TABLE_NAME AS tableName,COLUMN_NAME AS columnName,COLUMN_TYPE AS columnType,IS_NULLABLE AS isNullable,COLUMN_DEFAULT AS defaultValue,EXTRA AS extra,GENERATION_EXPRESSION AS generationExpression,CHARACTER_SET_NAME AS characterSetName,COLLATION_NAME AS collationName,DATETIME_PRECISION AS datetimePrecision FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('+marks+')',names);
 const [indexes]=await pool.execute('SELECT TABLE_NAME AS tableName,INDEX_NAME AS indexName,COLUMN_NAME AS columnName,SEQ_IN_INDEX AS position,NON_UNIQUE AS nonUnique FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('+marks+')',names);
 const [foreignKeys]=await pool.execute('SELECT k.CONSTRAINT_NAME AS name,k.TABLE_NAME AS tableName,k.COLUMN_NAME AS columnName,k.REFERENCED_TABLE_NAME AS parentTable,k.REFERENCED_COLUMN_NAME AS parentColumn,k.ORDINAL_POSITION AS position,(k.REFERENCED_TABLE_SCHEMA=DATABASE()) AS sameSchema,r.DELETE_RULE AS deleteRule,r.UPDATE_RULE AS updateRule FROM information_schema.KEY_COLUMN_USAGE k JOIN information_schema.REFERENTIAL_CONSTRAINTS r ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME AND r.TABLE_NAME=k.TABLE_NAME WHERE k.TABLE_SCHEMA=DATABASE() AND k.TABLE_NAME IN ('+marks+') AND k.REFERENCED_TABLE_NAME IS NOT NULL',names);
 const [checks]=await pool.execute('SELECT t.CONSTRAINT_NAME AS name,t.TABLE_NAME AS tableName,c.CHECK_CLAUSE AS clause,t.ENFORCED AS enforced FROM information_schema.TABLE_CONSTRAINTS t JOIN information_schema.CHECK_CONSTRAINTS c ON c.CONSTRAINT_SCHEMA=t.CONSTRAINT_SCHEMA AND c.CONSTRAINT_NAME=t.CONSTRAINT_NAME WHERE t.TABLE_SCHEMA=DATABASE() AND t.TABLE_NAME IN ('+marks+') AND t.CONSTRAINT_TYPE=?',[...names,'CHECK']);
 return evaluateProductDeliverySchema({serverVersion:version?.version,tables,columns,indexes,foreignKeys,checks},{migrationSql});
}
export async function requireProductDeliverySchema(pool){
 const result=await inspectProductDeliverySchema(pool);if(result.state!=='APPLIED')invalid();return result;
}

export {definitions as splitReviewedSqlDefinitions};

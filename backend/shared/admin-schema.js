// Read-only, fail-closed metadata check for the proposed Admin write tables.
const definitions={
 admin_change_receipts:{operation_id:'char(36)',actor_user_id:'bigint',resource_kind:'varchar(16)',action:'varchar(32)',resource_id:'bigint',request_hash:'binary(32)',state:'varchar(12)',before_version:'char(64)',after_version:'char(64)',reason:'varchar(500)',result_json:'json',created_at:'timestamp(6)'},
 review_moderation:{review_id:'bigint',state:'varchar(12)',revision:'bigint unsigned',decided_by:'bigint',reason:'varchar(500)',decision_operation_id:'char(36)',updated_at:'timestamp(6)'},
};
const nullable={admin_change_receipts:['resource_id','before_version','after_version','result_json'],review_moderation:['decided_by','reason','decision_operation_id']};
const checks={
 ck_admin_receipt_kind:['admin_change_receipts',"resource_kind IN ('account','service','review')"],
 ck_admin_receipt_state:['admin_change_receipts',"state IN ('PENDING','COMMITTED')"],
 ck_admin_receipt_result:['admin_change_receipts',"(state='PENDING' AND result_json IS NULL) OR (state='COMMITTED' AND resource_id IS NOT NULL AND after_version IS NOT NULL AND result_json IS NOT NULL AND JSON_TYPE(result_json)='OBJECT')"],
 ck_review_moderation_state:['review_moderation',"state IN ('PENDING','APPROVED','REJECTED')"],
 ck_review_moderation_revision:['review_moderation','revision>=1'],
 ck_review_moderation_decision:['review_moderation',"(state='PENDING' AND decided_by IS NULL AND reason IS NULL AND decision_operation_id IS NULL) OR (state IN ('APPROVED','REJECTED') AND decided_by IS NOT NULL AND reason IS NOT NULL AND CHAR_LENGTH(TRIM(reason))>=3 AND decision_operation_id IS NOT NULL)"],
};
// Limited expression grammar, following the existing Payment preflight approach.
// Understand MySQL charset prefixes/escaped literal delimiters; never eval SQL or generally unescape it.
export function canonicalAdminCheck(input){
 const invalid=()=>{throw Error('ADMIN_CHECK_EXPRESSION_UNSUPPORTED')},tokens=[];
 const re=/\s+|`(?:``|[^`])+`|\\'[A-Za-z0-9_]+\\'|'(?:''|[^'])*'|[A-Za-z_][A-Za-z0-9_]*|\d+|>=|<=|<>|!=|[=><(),]/gy;let at=0,m;
 if(typeof input!=='string')invalid();
 while(at<input.length){re.lastIndex=at;m=re.exec(input);if(!m)invalid();const v=m[0];at=re.lastIndex;if(/^\s+$/.test(v))continue;if(v.startsWith("\\'")&&v.endsWith("\\'"))tokens.push(['string',v.slice(2,-2)]);else if(v.startsWith("'"))tokens.push(['string',v.slice(1,-1).replaceAll("''","'")]);else if(v.startsWith('`'))tokens.push(['word',v.slice(1,-1).replaceAll('``','`').toLowerCase()]);else if(/^\d+$/.test(v))tokens.push(['number',BigInt(v).toString()]);else tokens.push([/^[a-z_]/i.test(v)?'word':'symbol',v.toLowerCase()]);}
 let i=0;const match=v=>tokens[i]?.[0]!=='string'&&tokens[i]?.[1]===v,take=v=>{if(!match(v))invalid();i++};
 function atom(){const t=tokens[i];if(!t)invalid();if(match('(')){i++;const v=or();take(')');return v}if(['json_type','trim','char_length'].some(match)){const name=tokens[i++][1];take('(');const arg=atom();take(')');if(name==='json_type'&&(arg[0]!=='word'||arg[1]!=='result_json')||name==='trim'&&(arg[0]!=='word'||arg[1]!=='reason')||name==='char_length'&&(arg[0]!=='call'||arg[1]!=='trim'))invalid();return['call',name,arg]}if(t[0]==='word'&&/^_(?:utf8mb4|utf8mb3|utf8|ascii|latin1|cp850)$/.test(t[1])&&tokens[i+1]?.[0]==='string')i++;const value=tokens[i++];if(!value||!['word','number','string'].includes(value[0]))invalid();return value}
 function compare(){const left=atom();if(match('is')){i++;const not=match('not');if(not)i++;take('null');return['is-null',left,not]}if(match('in')){i++;take('(');const values=[atom()];while(match(',')){i++;values.push(atom())}take(')');return['in',left,values.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]}if(tokens[i]?.[0]==='symbol'&&['=','>','<','>=','<=','<>','!='].includes(tokens[i][1])){const op=tokens[i++][1];return[op==='!='?'<>':op,left,atom()]}return left}
 function combine(op,read){const first=read();if(!match(op))return first;const values=[first];while(match(op)){i++;values.push(read())}return[op,...values.flatMap(v=>v[0]===op?v.slice(1):[v]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]}
 const and=()=>combine('and',compare);function or(){return combine('or',and)}const tree=or();if(i!==tokens.length)invalid();return JSON.stringify(tree);
}
export async function adminSchemaReady(pool,{reviews=false}={}){
 const names=reviews?Object.keys(definitions):['admin_change_receipts'];
 const[tables]=await pool.execute('SELECT TABLE_NAME,ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (?,?)',['admin_change_receipts','review_moderation']);
 if(names.some(n=>!tables.some(t=>t.TABLE_NAME===n&&t.ENGINE==='InnoDB')))return false;
 const[columns]=await pool.execute('SELECT TABLE_NAME,COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,CHARACTER_SET_NAME,COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (?,?)',['admin_change_receipts','review_moderation']);
 if(names.some(n=>Object.entries(definitions[n]).some(([c,t])=>!columns.some(x=>x.TABLE_NAME===n&&x.COLUMN_NAME===c&&String(x.COLUMN_TYPE).toLowerCase()===t&&x.IS_NULLABLE===(nullable[n].includes(c)?'YES':'NO')))))return false;
 const[keys]=await pool.execute('SELECT TABLE_NAME,CONSTRAINT_NAME,COLUMN_NAME,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME,REFERENCED_TABLE_SCHEMA FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (?,?)',['admin_change_receipts','review_moderation']);
 const[[db]]=await pool.query('SELECT DATABASE() AS name');
 const pk=(table,column)=>{const rows=keys.filter(k=>k.TABLE_NAME===table&&k.CONSTRAINT_NAME==='PRIMARY');return rows.length===1&&rows[0].COLUMN_NAME===column};
 const fk=(table,column,parent,parentColumn='id')=>keys.some(k=>k.TABLE_NAME===table&&k.COLUMN_NAME===column&&k.REFERENCED_TABLE_NAME===parent&&k.REFERENCED_COLUMN_NAME===parentColumn&&k.REFERENCED_TABLE_SCHEMA===db.name&&keys.filter(s=>s.TABLE_NAME===table&&s.CONSTRAINT_NAME===k.CONSTRAINT_NAME).length===1);
 if(!pk('admin_change_receipts','operation_id')||!fk('admin_change_receipts','actor_user_id','users'))return false;
 if(reviews&&(!pk('review_moderation','review_id')||!fk('review_moderation','review_id','reviews')||!fk('review_moderation','decided_by','users')||!fk('review_moderation','decision_operation_id','admin_change_receipts','operation_id')))return false;
 const ascii=[['admin_change_receipts','operation_id'],['admin_change_receipts','before_version'],['admin_change_receipts','after_version'],...(reviews?[['review_moderation','decision_operation_id']]:[])];
 if(ascii.some(([t,c])=>!columns.some(x=>x.TABLE_NAME===t&&x.COLUMN_NAME===c&&x.CHARACTER_SET_NAME==='ascii'&&x.COLLATION_NAME==='ascii_bin')))return false;
 if(reviews){const[indexes]=await pool.execute("SELECT TABLE_NAME,INDEX_NAME,NON_UNIQUE,COLUMN_NAME,SEQ_IN_INDEX FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='review_moderation' AND INDEX_NAME='uq_review_moderation_operation'");if(indexes.length!==1||Number(indexes[0].NON_UNIQUE)!==0||indexes[0].COLUMN_NAME!=='decision_operation_id'||Number(indexes[0].SEQ_IN_INDEX)!==1)return false;}
 const[constraints]=await pool.execute("SELECT t.TABLE_NAME,t.CONSTRAINT_NAME,t.ENFORCED,c.CHECK_CLAUSE FROM information_schema.TABLE_CONSTRAINTS t JOIN information_schema.CHECK_CONSTRAINTS c ON c.CONSTRAINT_SCHEMA=t.CONSTRAINT_SCHEMA AND c.CONSTRAINT_NAME=t.CONSTRAINT_NAME WHERE t.TABLE_SCHEMA=DATABASE() AND t.CONSTRAINT_TYPE='CHECK' AND t.TABLE_NAME IN (?,?)",['admin_change_receipts','review_moderation']);
 try{return Object.entries(checks).filter(([,v])=>names.includes(v[0])).every(([n,[table,clause]])=>{const rows=constraints.filter(r=>r.CONSTRAINT_NAME===n);return rows.length===1&&rows[0].TABLE_NAME===table&&rows[0].ENFORCED==='YES'&&canonicalAdminCheck(rows[0].CHECK_CLAUSE)===canonicalAdminCheck(clause)})}catch{return false}
}

/** Deployment preflight only. Never treats a partially created proposal as safe to reapply. */
export async function inspectAdminSchema(pool){
 const[rows]=await pool.execute("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('admin_change_receipts','review_moderation')");
 const tablesPresent=rows.map(r=>r.TABLE_NAME).sort();
 if(tablesPresent.length===0)return{state:'NOT_APPLIED',tablesPresent};
 if(tablesPresent.length!==2)return{state:'PARTIAL',tablesPresent};
 return{state:await adminSchemaReady(pool,{reviews:true})?'APPLIED':'PARTIAL',tablesPresent};
}

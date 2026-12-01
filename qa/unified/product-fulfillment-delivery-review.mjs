// Offline proposal inspection only. Not a migration executor or live schema APPLIED checker.
const fail=()=>{throw Error('PRODUCT_DELIVERY_SQL_REVIEW_REJECTED')};
export function reviewProductDeliveryProposal(sql){
 if(typeof sql!=='string'||sql.length>64000)fail();
 const clean=sql.replace(/^\s*--.*$/gm,'');if(/--|\/\*|#/.test(clean))fail();
 const split=(text,separator)=>{let quote=null,depth=0,start=0;const result=[];for(let i=0;i<text.length;i++){const c=text[i];if(quote){if(c==='\\'){i++;continue}if(c===quote){if(text[i+1]===quote)i++;else quote=null}continue}if(c==="'"||c===String.fromCharCode(96)){quote=c;continue}if(c==='(')depth++;if(c===')'&&--depth<0)fail();if(c===separator&&depth===0){result.push(text.slice(start,i).trim());start=i+1}}if(quote||depth!==0)fail();const last=text.slice(start).trim();if(last)result.push(last);return result};
 const names=['product_delivery_contracts','product_delivery_assignments','product_delivery_commands'],statements=split(clean,';');if(statements.length!==3)fail();
 const tables={},constraints=new Set(),foreignKeys=[],checks=[];let columns=0,indexes=0;
 for(const [n,s]of statements.entries()){
  const m=/^CREATE TABLE ([a-z_]+)\s*\(([\s\S]+)\)\s*ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci$/i.exec(s);if(!m||m[1]!==names[n])fail();const t={columns:{},indexes:[],checks:[]};tables[m[1]]=t;
  for(const part of split(m[2],',')){
   const fk=/^CONSTRAINT ([a-z0-9_]+) FOREIGN KEY\s*\(([^)]+)\) REFERENCES ([a-z_]+)\s*\(([^)]+)\)$/i.exec(part);
   const check=/^CONSTRAINT ([a-z0-9_]+) CHECK\s*\(([\s\S]+)\)$/i.exec(part);
   if(fk||check){const name=(fk??check)[1];if(constraints.has(name))fail();constraints.add(name);if(fk)foreignKeys.push({name,table:m[1],columns:fk[2].replaceAll(' ',''),parent:fk[3],parentColumns:fk[4].replaceAll(' ','')});else{checks.push({name,table:m[1],expression:check[2]});t.checks.push(name)}continue}
   if(/^(?:PRIMARY KEY\s*\(|(?:UNIQUE )?KEY\s+[a-z_])/i.test(part)){indexes++;t.indexes.push(part);continue}
   const col=/^([a-z_]+) (BIGINT|SMALLINT UNSIGNED|VARCHAR\(\d+\)|CHAR\(\d+\)|BINARY\(\d+\)|DATETIME\(3\)|JSON)([\s\S]*)$/.exec(part);if(!col||t.columns[col[1]])fail();t.columns[col[1]]=col[2]+col[3];columns++;
  }
 }
 const expected=[
 ['product_order_id','product_orders','id'],
 ['product_order_id','product_delivery_contracts','product_order_id'],['product_order_id','product_fulfillments','product_order_id'],['employee_id','employees','id'],['assigned_by','users','id'],['voided_by','users','id'],
 ['product_order_id,assignment_id','product_delivery_assignments','product_order_id,id'],['actor_user_id','users','id'],['payment_confirmation_id','payment_confirmations','id']
 ];
 if(columns!==32||indexes!==11||foreignKeys.length!==9||checks.length!==14||foreignKeys.some((f,i)=>[f.columns,f.parent,f.parentColumns].join('|')!==expected[i].join('|')))fail();
 for(const f of foreignKeys)for(const col of f.columns.split(',')){const expectedType=f.parent==='payment_confirmations'?'CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL':col==='voided_by'?'BIGINT NULL':'BIGINT NOT NULL';if(tables[f.table].columns[col]!==expectedType)fail();}
 const active=tables.product_delivery_assignments.columns.active_product_order_id;
 if(active!=='BIGINT GENERATED ALWAYS AS (CASE WHEN voided_at IS NULL THEN product_order_id ELSE NULL END) STORED')fail();
 if(!tables.product_delivery_assignments.indexes.includes('UNIQUE KEY uq_pda_active_order(active_product_order_id)')||!tables.product_delivery_assignments.indexes.includes('UNIQUE KEY uq_pda_order_assignment(product_order_id,id)'))fail();
 const lifecycle=checks.find(c=>c.name==='chk_pda_status')?.expression.replaceAll(' ','');if(lifecycle!=="statusIN('ASSIGNED','ACCEPTED','IN_PROGRESS','DONE')")fail();
 return{status:'PROPOSAL_STATIC_REVIEW_PASS',executed:false,tables:names,columns,indexes,foreignKeys,checks,netNewTables:3,netNewForeignKeys:9,netNewChecks:14,expectedAfter011:{tables:57,foreignKeys:93,checks:61},legacyBackfill:false,liveDDL:'NOT_RUN'};
}
export function deliveryRestoreWritableColumns(columns){
 if(!Array.isArray(columns)||!columns.length)throw Error('DELIVERY_RESTORE_COLUMNS_UNKNOWN');
 const names=new Set();return columns.filter(c=>{if(!c||typeof c.columnName!=='string'||!/^[a-z_][a-z0-9_]*$/.test(c.columnName)||names.has(c.columnName)||typeof c.extra!=='string'||typeof c.generationExpression!=='string')throw Error('DELIVERY_RESTORE_COLUMNS_UNKNOWN');names.add(c.columnName);
 const generated=/\b(?:STORED|VIRTUAL) GENERATED\b/.test(c.extra);if(generated!==Boolean(c.generationExpression))throw Error('DELIVERY_RESTORE_COLUMNS_UNKNOWN');return!generated}).map(c=>c.columnName);
}

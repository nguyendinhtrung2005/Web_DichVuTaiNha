// Proposed CAS + immutable receipt contract. Default OFF; no SQL on import.
import{createHash}from'node:crypto';
import{requireCatalogWriteSchema}from'./catalog-write-schema.js';
import{productCatalogTransaction,createProductRepository}from'./product-repository.js';
const fail=(statusCode,code)=>{throw Object.assign(Error(code),{statusCode,code})};
const id=x=>typeof x==='string'&&/^[1-9]\d{0,18}$/.test(x)&&BigInt(x)<=9223372036854775807n;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const actions=['category.create','category.update','product.create','product.update','product.status','product.inventory'];
function releaseConnection(c){try{c.release()}catch{try{c.destroy()}catch{ /* Cleanup cannot replace a committed receipt or the original error. */ }}}
function canonical(x){if(x instanceof Date)return x.toISOString();if(Array.isArray(x))return x.map(canonical);if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).filter(k=>k!=='version').sort().map(k=>[k,canonical(x[k])]));return x}
export function catalogVersion(value){if(!value||typeof value!=='object')fail(503,'CATALOG_VERSION_UNPROVEN');return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex')}
export function catalogCommand(actor,action,target,input,command){
 if(!id(actor)||!actions.includes(action)||target!==null&&!id(target)||!command||Object.keys(command).sort().join(',')!=='expectedVersion,operationId'||!uuid(command.operationId))fail(400,'INVALID_CATALOG_COMMAND');
 const creating=action.endsWith('.create');if(creating?target!==null||command.expectedVersion!==null:target===null||!/^[a-f0-9]{64}$/.test(command.expectedVersion??''))fail(400,'CATALOG_EXPECTED_VERSION_REQUIRED');
 const requestHash=createHash('sha256').update(JSON.stringify(canonical({actor,action,target,input,command}))).digest('hex');return{actor,action,target,input,...command,requestHash,kind:action.startsWith('product.')?'product':'category'};
}
function receipt(row,actor){if(!row||String(row.actor_user_id)!==actor)fail(404,'CATALOG_OPERATION_NOT_FOUND');let data;try{data=typeof row.result_json==='string'?JSON.parse(row.result_json):row.result_json}catch{fail(503,'CATALOG_RECEIPT_INVALID')}
 const hash=x=>Buffer.isBuffer(x)?x.toString('hex'):x;
 if(!data||data.version!==1||data.state!=='COMMITTED'||data.operationId!==row.operation_id||data.resourceKind!==row.resource_kind||data.resourceId!==String(row.resource_id)||data.action!==row.action||data.afterVersion!==hash(row.after_version)||data.beforeVersion!==(row.before_version==null?null:hash(row.before_version))||!uuid(data.operationId)||!id(data.resourceId)||!actions.includes(data.action)||!/^[a-f0-9]{64}$/.test(data.afterVersion)||!/^[a-f0-9]{64}$/.test(hash(row.request_hash)??''))fail(503,'CATALOG_RECEIPT_INVALID');
 return data;
}
export function createCatalogWriteEngine(pool,{approved=false,enabled=true,assertSchema=requireCatalogWriteSchema,repositoryFactory=createProductRepository}={}){
 const ready=async()=>{if(approved!==true)fail(409,'CATALOG_WRITE_POLICY_REQUIRED');if(typeof assertSchema!=='function'||(await assertSchema(pool))?.state!=='APPLIED')fail(503,'CATALOG_WRITE_SCHEMA_UNPROVEN')};
 async function admin(c,actor){const[rows]=await c.execute('SELECT id,role,status FROM users WHERE id=? FOR SHARE',[actor]);if(rows.length!==1||rows[0].role!=='ADMIN'||rows[0].status!=='ACTIVE')fail(403,'CATALOG_ADMIN_REQUIRED')}
 return{
  async capabilities(){if(approved!==true)return{enabled:false,status:'PENDING_OWNER_DECISION'};await ready();return{enabled:enabled===true,status:'CONFIRMED',contractVersion:1,physicalDelete:false}},
  async operation(actor,op){await ready();if(!id(actor)||!uuid(op))fail(400,'INVALID_CATALOG_COMMAND');const c=await pool.getConnection();try{await admin(c,actor);const[rows]=await c.execute('SELECT * FROM catalog_write_receipts WHERE operation_id=?',[op]);return receipt(rows[0],actor)}finally{releaseConnection(c)}},
  async execute(actor,action,target,input,command){await ready();if(enabled!==true)fail(409,'CATALOG_WRITE_DISABLED');const d=catalogCommand(actor,action,target,input,command),c=await pool.getConnection();let held=false,discard=false,uncertain=false;
   try{
    uncertain=true;const[[lock]]=await c.execute("SELECT GET_LOCK(SHA2(CONCAT(DATABASE(),':catalog-command:',?),256),3) AS acquired",[d.operationId]);
    if(![0,1,'0','1'].includes(lock?.acquired))fail(503,'CATALOG_LOCK_UNPROVEN');uncertain=false;if(Number(lock.acquired)!==1)fail(409,'CATALOG_OPERATION_BUSY');held=true;
    await c.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    return await productCatalogTransaction({getConnection:async()=>({beginTransaction:c.beginTransaction.bind(c),commit:c.commit.bind(c),rollback:c.rollback.bind(c),release(){},destroy(){discard=true;try{c.destroy()}catch{ /* The session is already discarded/fenced; never release or retry after cleanup failure. */ }}})},async()=>{
     await admin(c,actor);
     const[prior]=await c.execute('SELECT * FROM catalog_write_receipts WHERE operation_id=? FOR SHARE',[d.operationId]);
     if(prior.length){const row=prior[0],hash=Buffer.isBuffer(row.request_hash)?row.request_hash.toString('hex'):row.request_hash;if(String(row.actor_user_id)!==actor||hash!==d.requestHash)fail(409,'CATALOG_OPERATION_REUSED');return{...receipt(row,actor),replayed:true}}
     const repo=repositoryFactory(pool,{connection:c});let before=null;
     // Lock category before product, matching the existing Product save path. No external HTTP under locks.
     if(d.kind==='category'&&target)await c.execute('SELECT id FROM product_categories WHERE id=? FOR UPDATE',[target]);
     if(d.kind==='product'&&target){const[peek]=await c.execute('SELECT category_id FROM products WHERE id=?',[target]);if(peek.length!==1)fail(404,'PRODUCT_NOT_FOUND');const cats=[String(peek[0].category_id),...(input.categoryId?[String(input.categoryId)]:[])].sort((a,b)=>BigInt(a)<BigInt(b)?-1:1);for(const cat of [...new Set(cats)])await c.execute('SELECT id FROM product_categories WHERE id=? FOR UPDATE',[cat]);await c.execute('SELECT id FROM products WHERE id=? FOR UPDATE',[target]);await c.execute('SELECT product_id FROM product_inventory WHERE product_id=? FOR UPDATE',[target]);}
     if(target){before=d.kind==='product'?await repo.getProduct(target):await repo.getCategory(target);if(!before)fail(404,'CATALOG_RESOURCE_NOT_FOUND');if(catalogVersion(before)!==d.expectedVersion)fail(409,'CATALOG_STALE_VERSION')}
     let after;if(action==='category.create')after=await repo.createCategory(input);else if(action==='category.update')after=await repo.updateCategory(target,input);else if(action==='product.create'||action==='product.update')after=await repo.saveProduct(input,target??undefined);else if(action==='product.status')after=await repo.updateStatus(target,input.status);else after=await repo.updateInventory(target,input);
     if(!after||!id(String(after.id)))fail(503,'CATALOG_RESULT_UNPROVEN');const result={version:1,state:'COMMITTED',operationId:d.operationId,resourceKind:d.kind,resourceId:String(after.id),action,beforeVersion:before?catalogVersion(before):null,afterVersion:catalogVersion(after)};
     await c.execute('INSERT INTO catalog_write_receipts(operation_id,actor_user_id,resource_kind,resource_id,action,request_hash,before_version,after_version,result_json) VALUES(?,?,?,?,?,?,?,?,?)',[d.operationId,actor,d.kind,result.resourceId,action,Buffer.from(d.requestHash,'hex'),result.beforeVersion?Buffer.from(result.beforeVersion,'hex'):null,Buffer.from(result.afterVersion,'hex'),JSON.stringify(result)]);
     return{...result,replayed:false};
    });
   }finally{
    if(!discard&&held)try{const[[r]]=await c.execute("SELECT RELEASE_LOCK(SHA2(CONCAT(DATABASE(),':catalog-command:',?),256)) AS released",[d.operationId]);if(![1,'1'].includes(r?.released))uncertain=true}catch{uncertain=true}
    if(!discard){if(uncertain){try{c.destroy()}catch{ /* The session is already discarded/fenced; never release or retry after cleanup failure. */ }}else releaseConnection(c)}
   }
  },
 };
}

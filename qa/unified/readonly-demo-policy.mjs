// Inert read-only demo boundaries. No credentials, processes or SQL on import.
const fail=()=>{throw Object.assign(Error('QA_DEMO_SQL_WRITE_BLOCKED'),{code:'QA_DEMO_SQL_WRITE_BLOCKED'})};
export function assertReadOnlySql(input){
 const sql=typeof input==='string'?input:input?.sql;if(typeof sql!=='string'||!sql.trim()||sql.length>262144||/\/\*[!+]/.test(sql))fail();
 let bare='',quote=null;
 for(let i=0;i<sql.length;i++){const c=sql[i],n=sql[i+1];if(quote){if(c==='\\'){i++;continue}if(c===quote){if(n===quote)i++;else quote=null}continue}if(c==="'"||c==='"'){quote=c;bare+=' ? ';continue}if(c===String.fromCharCode(96)){let identifier='';for(i++;i<sql.length&&sql[i]!==String.fromCharCode(96);i++)identifier+=sql[i];if(sql[i]!==String.fromCharCode(96)||!/^[A-Za-z0-9_]+$/.test(identifier))fail();bare+=' '+identifier+' ';continue}if(c==='/'&&n==='*'){const end=sql.indexOf('*/',i+2);if(end<0)fail();i=end+1;bare+=' ';continue}if(c==='#'||c==='-'&&n==='-'&&/\s/.test(sql[i+2]||'')){while(i<sql.length&&sql[i]!=='\n')i++;bare+=' ';continue}bare+=c;}
 if(quote)fail();const clean=bare.trim().replace(/;\s*$/,'').trim(),upper=clean.toUpperCase();if(clean.includes(';'))fail();
 if(/^SELECT\b/.test(upper)){if(/\b(?:INSERT|UPDATE|DELETE|REPLACE|ALTER|DROP|CREATE|TRUNCATE|CALL|DO|INTO|OUTFILE|DUMPFILE|FOR\s+UPDATE|LOCK\s+IN|GET_LOCK|RELEASE_LOCK|SLEEP|BENCHMARK|LOAD_FILE|SYS_EXEC|SYS_EVAL)\b/.test(upper))fail();return sql}
 if(/^SHOW\s+(?:CREATE\s+TABLE|GRANTS\b|WARNINGS(?:\s+LIMIT\s+\d+)?$)/.test(upper))return sql;
 if(/^START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY$/i.test(clean)||/^START TRANSACTION READ ONLY$/i.test(clean))return sql;
 if(/^SET\s+(?:SESSION\s+)?time_zone\s*=\s*'(?:\+00:00|SYSTEM)'\s*;?$/i.test(sql.trim()))return sql;
 fail();
}
export function createReadOnlyPool(raw,{observe=async()=>{},stats={reads:0,blocked:0,sessionReadOnly:0,discarded:0}}={}){
 let ended=false;const initialized=new WeakSet();
 const acquire=async()=>{if(ended)throw Error('QA_DEMO_POOL_CLOSED');await observe();const c=await raw.getConnection();try{const key=c.connection??c;if(!initialized.has(key)){await c.query('SET SESSION TRANSACTION READ ONLY');initialized.add(key);stats.sessionReadOnly++;}return c}catch(e){stats.discarded++;c.destroy();throw e}};
 const checked=async(c,method,args)=>{try{assertReadOnlySql(args[0])}catch(e){stats.blocked++;throw e}await observe();stats.reads++;return c[method](...args)};
 const connection=async()=>{const c=await acquire();let closed=false,transaction=false;const close=()=>{if(closed)return;closed=true;if(transaction){stats.discarded++;c.destroy()}else c.release()};return Object.freeze({query:async(...a)=>{const r=await checked(c,'query',a);if(/^START TRANSACTION/i.test(typeof a[0]==='string'?a[0]:a[0].sql))transaction=true;return r},execute:(...a)=>checked(c,'execute',a),beginTransaction:async()=>{await checked(c,'query',['START TRANSACTION READ ONLY']);transaction=true},commit:async()=>{await c.commit();transaction=false},rollback:async()=>{await c.rollback();transaction=false},release:close,destroy:()=>{if(!closed){closed=true;stats.discarded++;c.destroy()}}})};
 const direct=async(method,args)=>{try{assertReadOnlySql(args[0])}catch(e){stats.blocked++;throw e}const c=await acquire();try{return await checked(c,method,args)}finally{c.release()}};
 return Object.freeze({query:(...a)=>direct('query',a),execute:(...a)=>direct('execute',a),getConnection:connection,end:async()=>{ended=true;await raw.end()}});
}
const loginPaths=new Set(['/api/v1/auth/login','/api/v1/portal-auth/login','/api/v1/auth/logout']);
export function readOnlyDemoHttp(handler,{service}){
 if(typeof handler!=='function')throw Error('QA_DEMO_HTTP_HANDLER_REQUIRED');
 return(req,res)=>{let path;try{const u=new URL(req.url,'http://localhost');path=u.pathname;if(/%2f|%5c|%00/i.test(path)||path.includes('\\'))throw Error()}catch{res.writeHead(400,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:{code:'INVALID_URL',message:'Đường dẫn không hợp lệ.'}}))}
 res.setHeader('X-CleanHome-Demo','read-only');
 const read=['GET','HEAD','OPTIONS'].includes(req.method)&&path!=='/api/v1/payment-ledger/vnpay/ipn';
 const session=req.method==='POST'&&((['auth','gateway'].includes(service)&&loginPaths.has(path))||(service==='auth'&&path==='/internal/v1/introspect')||(service==='nativeAuth'&&path==='/api/v1/auth/login')||(service==='nativeOrder'&&path==='/internal/v1/bookings/staff-context/batch'));
 if(!read&&!session){res.writeHead(403,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});return res.end(JSON.stringify({error:{code:'DEMO_READ_ONLY',message:'Phiên demo chỉ đọc. Thao tác ghi chưa được phê duyệt.'}}))}
 return handler(req,res);
 };
}

// Real localhost Auth/Catalog HTTP, in-memory users and product SQL doubles; not live MySQL.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createApp as authApp } from '../auth-service/src/app.js';
import { createApp as catalogApp } from '../service-service/src/app.js';
import { createConfig } from '../shared/config.js';
import { hashPassword } from '../shared/passwords.js';
import { listen,closeServer } from '../shared/http.js';
test('Catalog accepts real portal Admin session, denies Customer/Staff/missing session and honors logout plus Origin/JSON guards',async t=>{
 const password=randomBytes(32).toString('base64url'),encoded=await hashPassword(password),config=createConfig({}, {generateLocalSecrets:true});
 const users=['ADMIN','EMPLOYEE','CUSTOMER'].map((role,i)=>({id:String(i+1),full_name:'Synthetic '+role,phone:'039100000'+(i+1),password_hash:encoded,role,status:'ACTIVE',email:null,created_at:new Date(),employeeId:role==='EMPLOYEE'?'1':null,employeeStatus:role==='EMPLOYEE'?'ACTIVE':null}));
 const authRepo={async findByIdentifier(identifier){return users.find(u=>u.phone===identifier)||null;},async findById(id){return users.find(u=>u.id===id)||null;}};
 const auth=await listen(authApp({repository:authRepo,config}),0);t.after(()=>closeServer(auth));config.urls.auth='http://127.0.0.1:'+auth.address().port;
 let selects=0;const pool={async execute(sql){assert.match(sql,/^SELECT/);selects++;return [[]];}};
 const catalog=await listen(catalogApp({repository:{},pool,config}),0);t.after(()=>closeServer(catalog));const url='http://127.0.0.1:'+catalog.address().port+'/api/v1/admin/product-categories';
 const request=async(cookie,{method='GET',origin=config.origins.admin,type='application/json'}={})=>fetch(url,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(origin?{Origin:origin}:{}),'Content-Type':type},...(method==='POST'?{body:'{}'}:{})});
 const cookies=[];
 for(const user of users){const customer=user.role==='CUSTOMER',origin=customer?config.origins.customer:user.role==='ADMIN'?config.origins.admin:config.origins.staff;
  const response=await fetch(config.urls.auth+'/api/v1/'+(customer?'auth/login':'portal-auth/login'),{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({identifier:user.phone,password,...(customer?{}:{role:user.role==='ADMIN'?'admin':'staff'})})});
  assert.equal(response.status,200);cookies.push(response.headers.get('set-cookie').split(';')[0]);await response.body.cancel();
 }
 const [admin,staff,customer]=cookies;
 assert.equal((await request(admin)).status,200);assert.equal(selects,1);
 for(const cookie of [staff,customer])assert.equal((await request(cookie)).status,403);
 assert.equal((await request()).status,401);assert.equal(selects,1);
 assert.equal((await request(admin,{origin:config.origins.customer})).status,403);
 assert.equal((await request(admin,{method:'POST',origin:''})).status,403);
 assert.equal((await request(admin,{method:'POST',type:'text/plain'})).status,415);
 const logout=await fetch(config.urls.auth+'/api/v1/auth/logout',{method:'POST',headers:{Origin:config.origins.admin,Cookie:admin,'Content-Type':'application/json'},body:'{}'});assert.equal(logout.status,200);await logout.body.cancel();
 assert.equal((await request(admin)).status,401);assert.equal(selects,1);
});

// Keep the existing Admin009 receipt engine; arbitrate disable before it opens a transaction.
// A pool of size1 remains safe: the receipt engine borrows the already-owned connection.
export async function withAdminEmployeeLease(pool,workload,userId,operation){
 if(!workload)return operation(pool);
 workload.assertReady();const c=await pool.getConnection();let discarded=false;
 const discard=()=>{if(discarded)return;discarded=true;try{c.destroy()}catch{ /* The session was marked discarded before transport cleanup; never release it. */ }};
 try{return await workload.withLease(c,{actorUserId:userId},async lease=>{
  const borrowed={execute:c.execute.bind(c),query:c.query.bind(c),beginTransaction:c.beginTransaction.bind(c),commit:c.commit.bind(c),rollback:c.rollback.bind(c),release(){},destroy:lease.discard};
  return operation({execute:c.execute.bind(c),query:c.query.bind(c),getConnection:async()=>borrowed});
 },{discard})}finally{if(!discarded)c.release()}
}

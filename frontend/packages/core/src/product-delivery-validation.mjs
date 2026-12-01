// One wire contract shared by the server BFF and typed UI; unrelated booking jobs are never accepted.
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export const deliveryId=x=>typeof x==='string'&&/^[1-9]\d{0,18}$/.test(x)&&BigInt(x)<=9223372036854775807n;
export const deliveryOperationId=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const revision=x=>Number.isSafeInteger(x)&&x>=1;
const date=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const keys=(x,allowed)=>Object.keys(x).every(k=>allowed.includes(k));
export function validProductDeliveryJob(x,detail=false){
 if(!record(x)||!keys(x,['id','productOrderId','status','revision','assignedAt','acceptedAt','startedAt','deliveredAt','voided',...(detail?['contact']:[])])||!deliveryId(x.id)||!deliveryId(x.productOrderId)||!revision(x.revision)||!date(x.assignedAt)||typeof x.voided!=='boolean')return false;
 const index=['ASSIGNED','ACCEPTED','IN_PROGRESS','DONE'].indexOf(x.status);if(index<0||x.revision<index+1||x.voided&&index>1)return false;
 let previous=x.assignedAt;
 for(const[field,n]of[['acceptedAt',1],['startedAt',2],['deliveredAt',3]]){const value=x[field];if(index>=n){if(!date(value)||value<previous)return false;previous=value}else if(value!==null)return false}
 if(detail){const c=x.contact;if(!record(c)||!keys(c,['name','phone','address','region'])||!['name','phone','address'].every(k=>typeof c[k]==='string'&&c[k].trim()&&c[k].length<=2000)||c.region!==undefined&&(typeof c.region!=='string'||c.region.length>500))return false}
 return true;
}
export function validProductDeliveryAck(x){return record(x)&&keys(x,['operationId','state','productOrderId','assignmentId','status','revision','replayed'])&&deliveryOperationId(x.operationId)&&x.state==='COMMITTED'&&deliveryId(x.productOrderId)&&deliveryId(x.assignmentId)&&['ASSIGNED','ACCEPTED','IN_PROGRESS','DONE'].includes(x.status)&&revision(x.revision)&&typeof x.replayed==='boolean'}
export function deliveryAckMatches(x,expected){return validProductDeliveryAck(x)&&x.operationId===expected.operationId&&(!expected.productOrderId||x.productOrderId===expected.productOrderId)&&(!expected.assignmentId||x.assignmentId===expected.assignmentId)&&(!expected.status||x.status===expected.status)&&(!expected.expectedRevision||x.revision===expected.expectedRevision+1)&&(!expected.status||expected.status!=='ASSIGNED'||x.revision===1)}
export function validProductDeliveryPage(x){return record(x)&&keys(x,['items','total','page','limit'])&&Array.isArray(x.items)&&x.items.length<=100&&x.items.every(v=>validProductDeliveryJob(v))&&Number.isSafeInteger(x.total)&&x.total>=0&&Number.isSafeInteger(x.page)&&x.page>=1&&x.page<=10000&&Number.isSafeInteger(x.limit)&&x.limit>=1&&x.limit<=100&&x.items.length<=x.limit&&x.items.length<=x.total}

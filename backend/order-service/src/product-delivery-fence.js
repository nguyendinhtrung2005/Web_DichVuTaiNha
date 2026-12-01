// Durable schema/marker fence; never infer delivery mode from an action flag.
import {HttpError} from '../../shared/http.js';
import {requireProductDeliverySchema} from './product-delivery-schema.js';
import {productDeliveryMode} from './product-delivery-contract.js';
const fail=(s,c)=>{throw new HttpError(s,c,c)};
export async function deliverySchemaPresence(c){
 const[rows]=await c.execute("SELECT COUNT(*) AS deliveryPresent FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('product_delivery_contracts','product_delivery_assignments','product_delivery_commands')");
 const raw=rows[0]?.deliveryPresent;if(typeof raw!=='number'&&(typeof raw!=='string'||!/^\d+$/.test(raw)))fail(503,'PRODUCT_DELIVERY_SCHEMA_UNPROVEN');const count=Number(raw);if(count===0)return false;if(count!==3)fail(503,'PRODUCT_DELIVERY_SCHEMA_UNPROVEN');
 await requireProductDeliverySchema(c);return true;
}
export async function deliveryMarker(c,orderId,{presence=deliverySchemaPresence}={}){
 if(!await presence(c))return{required:false};
 const[rows]=await c.execute('SELECT * FROM product_delivery_contracts WHERE product_order_id=? FOR SHARE',[orderId]);
 if(rows.length>1)fail(503,'PRODUCT_DELIVERY_POLICY_NOT_PROVEN');
 return productDeliveryMode({schemaState:'APPLIED',policy:rows[0]??null,orderId:String(orderId)});
}
export async function initializeDeliveryMarker(c,orderId,participant,{presence=deliverySchemaPresence}={}){
 if(!await presence(c))return false;
 // Once011 is deployed, an old/unconfigured purchase writer cannot silently omit the marker.
 if(!participant||await participant.initialize(c,String(orderId))!==true)fail(503,'PRODUCT_DELIVERY_PURCHASE_PARTICIPANT_REQUIRED');return true;
}
export async function fenceDeliveryFulfillment(c,ctx,command,{participant,prepare=false,deliveryContext,presence}={}){
 const mode=await deliveryMarker(c,ctx.order.id,{presence});if(!mode.required)return mode;
 if(!participant||typeof participant.fenceFulfillment!=='function')fail(503,'PRODUCT_DELIVERY_FULFILLMENT_PARTICIPANT_REQUIRED');
 return participant.fenceFulfillment(c,ctx,command,{prepare,deliveryContext});
}
/** Called with the target users/employees rows already locked by Admin009. */
export async function assertNoOpenProductDelivery(c,{employeeId},{presence=deliverySchemaPresence}={}){
 if(!await presence(c))return;
 const[rows]=await c.execute("SELECT id FROM product_delivery_assignments WHERE employee_id=? AND voided_at IS NULL AND status IN ('ASSIGNED','ACCEPTED','IN_PROGRESS') LIMIT 1 FOR SHARE",[String(employeeId)]);
 if(rows.length)fail(409,'STAFF_HAS_OPEN_PRODUCT_DELIVERIES');
}

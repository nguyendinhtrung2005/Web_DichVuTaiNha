// Prepared isolated011 assembly. No SQL/credential access or service startup on import.
import{createEmployeeWorkloadProtocol}from'./employee-workload.js';
import{createProductDeliveryRepository}from'./product-delivery-repository.js';
import{createProductDeliveryStaffAuthenticator}from'./product-delivery-auth.js';
import{createStaffIncomeReadRepository}from'./staff-income-read.js';
import{createRepository as portalOrder}from'./repository.portal.js';
import{MysqlOrderRepository}from'./repository.js';
import{OrderTransitionService}from'./service.js';
import{createRepository as userRepository}from'../../user-service/src/repository.js';
export function createProductDeliveryIntegration({pool,policy,config,nativeAuth,actionsEnabled=false}){
 if(policy?.ownerConfirmed!==true||policy?.domainOwnership!=='ORDER'||policy?.version!==1||!/^[a-z][a-z0-9_]{0,63}$/.test(policy?.targetSchema??'')||!config)throw Error('PRODUCT_DELIVERY_OWNER_POLICY_REQUIRED');
 if(actionsEnabled!==false&&actionsEnabled!==true)throw Error('PRODUCT_DELIVERY_ACTION_FLAG_INVALID');
 const workload=createEmployeeWorkloadProtocol({schema:policy.targetSchema,approved:true,participants:{nativeOrder:1,productOrder:1,adminAccounts:1}});
 const delivery=createProductDeliveryRepository(pool,{enabled:actionsEnabled,policyApproved:true,workload});
 const nativeOrderRepository=new MysqlOrderRepository(pool,{employeeWorkload:workload});
 return Object.freeze({version:1,workload,delivery,
  staffIncome:createStaffIncomeReadRepository(pool,{enabled:actionsEnabled}),
  portalOrderRepository:portalOrder(pool,{...config,productDeliveryRepository:delivery}),
  nativeOrderRepository,nativeOrderService:new OrderTransitionService(nativeOrderRepository,{staffingEnabled:config.staffingEnabled===true,workloadRequired:true}),
  userRepository:userRepository(pool,{...config,employeeWorkload:workload}),
  authenticateProductDeliveryStaff:createProductDeliveryStaffAuthenticator({enabled:true,config:nativeAuth}),
 });
}

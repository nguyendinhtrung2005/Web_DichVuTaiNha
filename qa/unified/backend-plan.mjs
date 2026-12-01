// QA orchestration only. These profiles do not alter any service's routes or policies.
const portal = [['auth','auth-service'],['user','user-service'],['catalog','service-service'],['order','order-service'],['staff','staff-service'],['payment','payment-service'],['review','review-service'],['gateway','api-gateway']].map(([name,folder])=>Object.freeze({name,folder,kind:'portal',portKey:name}));
const native = [['nativeAuth','auth-service'],['nativeOrder','order-service'],['nativeStaff','staff-service']].map(([name,folder])=>Object.freeze({name,folder,kind:'native',portKey:name}));
export function qaBackendPlan(profile='full') {
  if(!['full','portal','staff','product'].includes(profile)) throw Error('QA_BACKEND_PROFILE_INVALID');
  if(profile==='product')return portal.filter(s=>['auth','user','catalog','order','payment','review','gateway'].includes(s.name));
  return [...(profile==='staff'?[]:portal),...(profile==='portal'?[]:native)];
}
/** Observe before/after each service, and close only successfully opened services on failure. */
export async function startQaBackendPlan(profile, {observe,start}) {
  const opened=[];
  try {
    for(const service of qaBackendPlan(profile)) {
      await observe('before',service);
      const component=await start(service);
      if(!component||typeof component.close!=='function')throw Error('QA_COMPONENT_CLOSE_REQUIRED');
      opened.push(component);
      await observe('after',service);
    }
    return opened;
  }catch(error){for(const component of [...opened].reverse()){try{await component.close();}catch{}}throw error;}
}

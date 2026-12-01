export function qaAcceptanceRoles(value='all') {
 if(value==='all')return['customer','admin','staff'];
 if(['customer','admin','staff'].includes(value))return[value];
 throw Error('QA_BROWSER_ROLE_INVALID');
}
export function qaRoleResources(role){
 if(!['customer','admin','staff'].includes(role))throw Error('QA_BROWSER_ROLE_INVALID');
 return{backendProfile:role==='staff'?'staff':'portal',frontendRole:role,maxConcurrentPages:1};
}
export async function withQaPage(cdp,task){
 const page=await cdp.newPage();let originalError;
 try{return await task(page);}catch(error){originalError=error;throw error;}finally{try{await page.close();}catch(error){if(!originalError)throw error;originalError.qaPageCleanupFailed=true;}}
}

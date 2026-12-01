import fs from 'node:fs/promises';
import path from 'node:path';
export const paymentEnvNames=['PAYMENT_V2_ENABLED','BANK_TRANSFER_ENABLED','BANK_TRANSFER_BANK_CODE','BANK_TRANSFER_ACCOUNT_NUMBER','BANK_TRANSFER_ACCOUNT_NAME','VNPAY_ENABLED','VNPAY_ENVIRONMENT','VNPAY_TMN_CODE','VNPAY_HASH_SECRET','VNPAY_PAYMENT_URL','VNPAY_RETURN_URL','VNPAY_IPN_URL'];
export function parsePaymentEnv(text){
 const result={};for(const line of text.replace(/^\uFEFF/,'').split(/\r?\n/)){if(!line.trim()||line.trim().startsWith('#'))continue;const m=/^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);if(!m||!paymentEnvNames.includes(m[1])||Object.hasOwn(result,m[1]))throw Error('QA_PAYMENT_CONFIG_INVALID');let v=m[2].trim();if(v.startsWith('"')&&v.endsWith('"')||v.startsWith("'")&&v.endsWith("'"))v=v.slice(1,-1);if(/[\r\n\x00]/.test(v)||v.length>1000)throw Error('QA_PAYMENT_CONFIG_INVALID');result[m[1]]=v;}return result;
}
export async function loadQaPaymentEnv(settings){
 const defaults={PAYMENT_V2_ENABLED:'false',BANK_TRANSFER_ENABLED:'false',VNPAY_ENABLED:'false'};
 if(settings.paymentV2Enabled!==true)return defaults;
 const file='E:/CleanHome_Unified_QA/config/payment.env';
 let stat;try{stat=await fs.lstat(file)}catch(e){if(e.code==='ENOENT')return defaults;throw e}
 if(!stat.isFile()||stat.isSymbolicLink()||(await fs.realpath(path.dirname(file))).toLowerCase()!==path.dirname(file).replaceAll('/','\\').toLowerCase())throw Error('QA_PAYMENT_CONFIG_UNSAFE');
 const env=parsePaymentEnv(await fs.readFile(file,'utf8'));return{...defaults,...env,PAYMENT_V2_ENABLED:env.PAYMENT_V2_ENABLED==='true'?'true':'false',VNPAY_ENABLED:settings.vnpaySandboxEnabled===true&&env.VNPAY_ENABLED==='true'?'true':'false'};
}

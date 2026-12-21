import{hasAsciiControl}from'../../shared/validation.js';
export const vnpayPaymentUrl='https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
export const vnpayTransactionUrl='https://sandbox.vnpayment.vn/merchant_webapi/api/transaction';
function url(value){try{return new URL(value);}catch{return null;}}
function publicHttps(value,path){const u=url(value);return Boolean(u&&u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname===path&&!/^(?:localhost|127\.|0\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|\[|.*\.localhost$)/i.test(u.hostname));}
export function loadPaymentV2Config(env=process.env,{customerOrigin=env.CUSTOMER_ORIGIN||'http://localhost:3001'}={}){
 const production=env.NODE_ENV==='production',enabled=!production&&env.PAYMENT_V2_ENABLED==='true';
 const bank={bankCode:env.BANK_TRANSFER_BANK_CODE||'',accountNumber:env.BANK_TRANSFER_ACCOUNT_NUMBER||'',accountName:env.BANK_TRANSFER_ACCOUNT_NAME||''};
 const bankConfigured=env.BANK_TRANSFER_ENABLED==='true'&&/^[A-Za-z0-9]{2,20}$/.test(bank.bankCode)&&/^\d{6,34}$/.test(bank.accountNumber)&&bank.accountName.length>=2&&bank.accountName.length<=120&&!hasAsciiControl(bank.accountName,{includeDelete:false});
 const returnUrl=env.VNPAY_RETURN_URL||'',ipnUrl=env.VNPAY_IPN_URL||'',returnParsed=url(returnUrl);
 const vnpay={enabled:env.VNPAY_ENABLED==='true',environment:env.VNPAY_ENVIRONMENT||'',tmnCode:env.VNPAY_TMN_CODE||'',hashSecret:env.VNPAY_HASH_SECRET||'',paymentUrl:env.VNPAY_PAYMENT_URL||vnpayPaymentUrl,returnUrl,ipnUrl};
 const vnpayConfigured=vnpay.enabled&&vnpay.environment==='sandbox'&&/^[A-Za-z0-9]{8}$/.test(vnpay.tmnCode)&&vnpay.hashSecret.length>=16&&vnpay.hashSecret.length<=256&&vnpay.paymentUrl===vnpayPaymentUrl&&returnParsed?.origin===customerOrigin&&!returnParsed.username&&!returnParsed.password&&['http:','https:'].includes(returnParsed.protocol)&&returnParsed.pathname==='/thanh-toan/ket-qua'&&!returnParsed.search&&!returnParsed.hash&&publicHttps(ipnUrl,'/api/v1/payment-ledger/vnpay/ipn');
 return{enabled,productionEnabled:false,environment:'QA',bankConfigured,bank,vnpayConfigured,vnpay,attemptTtlMs:15*60*1000,maxAttemptsPer15Minutes:5};
}

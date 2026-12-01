// QA public edge only. No credentials, process start or database access.
export const publicSandboxPorts=Object.freeze({proxy:8088,customer:3401,gateway:4300,payment:4306});
export const publicIpnPath='/api/v1/payment-ledger/vnpay/ipn';
export function publicSandboxOrigin(value){
 if(typeof value!=='string'||value.length>200)throw Error('PUBLIC_ORIGIN_REQUIRED');
 let u;try{u=new URL(value)}catch{throw Error('PUBLIC_ORIGIN_INVALID')}
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash||!/^https:\/\/[a-z0-9-]+\.(?:ngrok-free\.dev|ngrok-free\.app|ngrok\.app|ngrok\.dev)\/?$/i.test(value)||!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\./i.test(u.hostname))throw Error('PUBLIC_ORIGIN_INVALID');
 return u.origin;
}
const pages=new Set(['/','/dang-nhap','/dang-ky','/ho-so','/dich-vu','/dat-dich-vu','/san-pham','/gio-hang','/thanh-toan-san-pham','/don-san-pham','/don-cua-toi','/lich-su','/thanh-toan','/thanh-toan/ket-qua']);
const readApi=new Set(['auth/session','users/me','catalog/categories','catalog/services','catalog/product-categories','catalog/products','orders','product-orders','payments','reviews','reviews/service-summary','payment-ledger/history','payment-ledger/capabilities','payment-ledger/vnpay/return'].map(x=>'/api/v1/'+x));
export const pendingCustomerWriteRoutes=Object.freeze([
 'POST /api/v1/auth/login','POST /api/v1/auth/logout','POST /api/v1/orders','POST /api/v1/product-orders',
 'POST /api/v1/product-orders/:id/retry','POST /api/v1/payment-ledger/orders/:kind/:id','POST /api/v1/payment-ledger/:id/attempts',
]); // Review inventory, NOT an executable write allowlist.
const rootAssets=new Set(['/favicon.ico','/apple-icon.png','/icon-dark-32x32.png','/icon-light-32x32.png','/icon.svg','/placeholder-logo.png','/placeholder-logo.svg','/placeholder-user.jpg','/placeholder.jpg','/placeholder.svg']);
const localImage=p=>rootAssets.has(p)&&!p.endsWith('.ico')||/^\/images\/[A-Za-z0-9_./-]+\.(?:png|jpg|jpeg|webp|avif|svg)$/.test(p);
const deny=(status,code)=>({allowed:false,status,code});
export function publicSandboxRoute(method,raw){
 if(typeof raw!=='string'||raw.length>8192||!raw.startsWith('/')||raw.startsWith('//')||/[\u0000-\u0020\u007f\\#]/.test(raw))return deny(400,'PUBLIC_INVALID_TARGET');
 const rawPath=raw.split('?')[0];
 let pathname;try{pathname=decodeURIComponent(rawPath)}catch{return deny(400,'PUBLIC_INVALID_TARGET')}
 if(pathname.split('/').some(p=>p==='.'||p==='..')||/\/{2}|[\\%]/.test(pathname)||/%(?!5b|5d|28|29|40)/i.test(rawPath))return deny(400,'PUBLIC_AMBIGUOUS_PATH');
 if(pathname===publicIpnPath)return method==='GET'?{allowed:true,target:'gateway',kind:'ipn',rawTarget:raw}:deny(405,'PUBLIC_IPN_GET_REQUIRED');
 if(pathname.startsWith('/api/')){
  const permitted=readApi.has(pathname)||/^\/api\/v1\/(?:catalog\/(?:services|products)|orders|product-orders)\/[1-9]\d{0,18}$/.test(pathname)||/^\/api\/v1\/payment-ledger\/orders\/(?:booking|product)\/[1-9]\d{0,18}$/.test(pathname)||/^\/api\/v1\/payment-ledger\/attempts\/[A-Za-z0-9]{1,100}$/.test(pathname);
  if(!permitted)return deny(404,'PUBLIC_ROUTE_DENIED');
  return method==='GET'?{allowed:true,target:'gateway',kind:'api',rawTarget:raw}:deny(405,'PUBLIC_READ_ONLY');
 }
 const asset=/^\/_next\/static\/[A-Za-z0-9_/@()[\].-]+\.(?:js|css|woff2?|ttf|otf|png|jpg|jpeg|webp|avif|svg)$/.test(pathname)&&!pathname.endsWith('.map');
 const image=localImage(pathname);
 const page=pages.has(pathname)||/^\/(?:dich-vu|dat-dich-vu|san-pham|don|don-san-pham)\/[1-9]\d{0,18}$/.test(pathname);
 let optimizer=false;
 if(pathname==='/_next/image'){
  const query=new URLSearchParams(raw.includes('?')?raw.slice(raw.indexOf('?')+1):''),keys=[...query.keys()];
  optimizer=keys.length===3&&new Set(keys).size===3&&keys.every(k=>['url','w','q'].includes(k))&&localImage(query.get('url')||'')&&!/\/\.{1,2}(?:\/|$)|\/{2}/.test(query.get('url')||'')&&/^(?:16|32|48|64|96|128|256|384|640|750|828|1080|1200|1920|2048|3840)$/.test(query.get('w')||'')&&/^(?:[1-9]|[1-9]\d|100)$/.test(query.get('q')||'');
 }
 if(!(page||asset||image||optimizer||rootAssets.has(pathname)))return deny(404,'PUBLIC_ROUTE_DENIED');
 return ['GET','HEAD'].includes(method)?{allowed:true,target:'customer',kind:page?'page':'asset',rawTarget:raw}:deny(405,'PUBLIC_READ_ONLY');
}

/** Process-local origin only; never activate a provider or grant public write access. */
export function publicSandboxBackendEnvironment(settings,origin){
 origin=publicSandboxOrigin(origin);
 if(settings?.purpose!=='cleanhome-unified-disposable-qa'||settings.mysqlPort!==3309||settings.database!=='cleanhome_unified_qa_20261123'||settings.ports?.gateway!==4300||settings.ports?.customerFrontend!==3401||settings.ports?.payment!==4306||![settings.ports.staffFrontend,settings.ports.adminFrontend].every(p=>Number.isInteger(p)&&p>1024&&p<65536))throw Error('PUBLIC_BACKEND_QA_SETTINGS_INVALID');
 return Object.freeze({CUSTOMER_ORIGIN:origin,CORS_ORIGINS:[origin,'http://localhost:'+settings.ports.staffFrontend,'http://localhost:'+settings.ports.adminFrontend].join(','),COOKIE_SECURE:'true',PAYMENT_V2_ENABLED:'false',VNPAY_ENABLED:'false',BANK_TRANSFER_ENABLED:'false',PRODUCT_FULFILLMENT_ENABLED:'false',RECONCILIATION_WORKER_ENABLED:'false'});
}

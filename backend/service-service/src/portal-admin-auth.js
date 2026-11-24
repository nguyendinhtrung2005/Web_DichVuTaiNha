import { createAuthenticator } from '../../shared/service-client.js';
import { HttpError } from '../../shared/http.js';
// Uses the same signed cookie, JWKS + current session introspection as portal Admin orders.
export function createPortalAdminAuth(config) {
  const authenticate=createAuthenticator(config,'catalog');
  return async (req,res,next)=>{
    try {
      const origin=req.get('origin'),allowed=config.origins.admin;
      res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Vary','Origin');
      if(origin&&origin!==allowed)throw new HttpError(403,'ORIGIN_FORBIDDEN','Nguồn truy cập không được phép.');
      if(origin===allowed){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Credentials','true');}
      if(req.method==='OPTIONS'){
        if(origin!==allowed)throw new HttpError(403,'ORIGIN_REQUIRED','Nguồn truy cập không hợp lệ.');
        res.setHeader('Access-Control-Allow-Methods','GET,POST,PUT,PATCH,DELETE,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');return res.status(204).end();
      }
      if(!['GET','HEAD'].includes(req.method)){
        if(origin!==allowed)throw new HttpError(403,'ORIGIN_REQUIRED','Nguồn truy cập không hợp lệ.');
        if(!/^application\/json(?:;|$)/i.test(req.get('content-type')||''))throw new HttpError(415,'JSON_REQUIRED','Yêu cầu phải dùng application/json.');
      }
      const principal=await authenticate(req,'admin');
      req.authenticatedUser={id:principal.sub,role:'ADMIN'};req.admin={id:principal.sub};next();
    }catch(error){
      const known=error instanceof HttpError;
      res.status(known?error.status:503).json({error:{code:known?error.code:'AUTH_UNAVAILABLE',message:known?error.message:'Chưa thể xác thực tài khoản.'}});
    }
  };
}

import {adminMutationRoutes} from '../../shared/admin-routes.js';
import { createHttpApp, HttpError } from '../../shared/http.js';
import { adminListFilters } from '../../shared/admin-list.js';
import { object, text, phone, email } from '../../shared/validation.js';
import { createAuthenticator } from '../../shared/service-client.js';
export function createApp({ repository, config }) {
  return createHttpApp({ name: 'user', config, authenticate: createAuthenticator(config, 'user'), routes: [
      ...adminMutationRoutes('accounts',repository),
      {method:'GET',path:'/api/v1/users/me/commerce-capabilities',auth:'customer',handler:()=>repository.commerceCapabilities?.()??{cartPersistence:false}},
      {method:'GET',path:'/api/v1/users/me/address-capabilities',auth:'customer',handler:()=>repository.address?.capabilities()??{enabled:false,status:'PENDING_OWNER_DECISION'}},
      {method:'GET',path:'/api/v1/users/me/address',auth:'customer',handler:({principal})=>{if(!repository.address)throw new HttpError(409,'ADDRESS_POLICY_NOT_CONFIGURED','Địa chỉ chưa được cấu hình.');return repository.address.read(principal.sub)}},
      {method:'PUT',path:'/api/v1/users/me/address',auth:'customer',handler:({principal,body})=>{if(!repository.address)throw new HttpError(409,'ADDRESS_POLICY_NOT_CONFIGURED','Địa chỉ chưa được cấu hình.');return repository.address.save(principal.sub,body)}},
    { method: 'GET', path: '/api/v1/admin/accounts', auth: 'admin', handler: ({ url }) => repository.listAdmin(adminListFilters(url, 'accounts')) },
    { method: 'GET', path: '/api/v1/users/me', auth: 'customer', handler: async ({ principal }) => {
      const user = await repository.get(principal.sub);
      if (!user) throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy hồ sơ.');
      return user;
    } },
    { method: 'PATCH', path: '/api/v1/users/me', auth: 'customer', handler: async ({ principal, body }) => {
      object(body, ['name', 'phone'], ['email']);
      const name = text(body.name, 'name', 2, 100);
      if (!/\p{L}/u.test(name) || /\p{Cc}/u.test(name)) throw new HttpError(400, 'INVALID_INPUT', 'Họ tên không hợp lệ.');
      return repository.update(principal.sub, { name, phone: phone(body.phone), ...(Object.hasOwn(body, 'email') ? { email: email(body.email) } : {}) });
    } },
  ] });
}

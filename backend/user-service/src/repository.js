import {createCustomerAddress} from './customer-address.js';
import {createAdminAccounts} from './admin-accounts.js';
import { HttpError } from '../../shared/http.js';
import { adminListPage, literalLike } from '../../shared/admin-list.js';
import { userDto } from '../../shared/user-dto.js';
async function readCustomer(db, id) {
  const [rows] = await db.execute('SELECT id, full_name, phone, email, role, status, created_at FROM users WHERE id = ? AND role = ? AND status = ?', [id, 'CUSTOMER', 'ACTIVE']);
  if (!rows[0]) return null;
  const [addresses] = await db.execute('SELECT address_text FROM addresses WHERE user_id = ? ORDER BY id DESC LIMIT 1', [id]);
  return userDto(rows[0], addresses[0]?.address_text || '');
}

export function createRepository(pool,options={}) {
  const admin=createAdminAccounts(pool,{...(options.adminWriteOptions??{}),employeeWorkload:options.employeeWorkload});
  return {
    admin,
    commerceCapabilities:()=>({cartPersistence:options.customerCartPersistenceApproved===true}),
    address:createCustomerAddress(pool,{approved:options.customerAddressPolicyApproved===true}),
    async listAdmin(filters) {
      const conditions = ["role IN ('CUSTOMER', 'EMPLOYEE')"], values = [];
      if (filters.role) { conditions.push('role = ?'); values.push(filters.role === 'staff' ? 'EMPLOYEE' : 'CUSTOMER'); }
      // Preserve the canonical user DTO: every non-ACTIVE account is locked.
      if (filters.status) conditions.push(filters.status === 'active' ? "status = 'ACTIVE'" : "status <> 'ACTIVE'");
      if (filters.q) { conditions.push("(full_name LIKE ? ESCAPE '!' OR email LIKE ? ESCAPE '!' OR phone LIKE ? ESCAPE '!')"); values.push(...Array(3).fill(literalLike(filters.q))); }
      const where = ' WHERE ' + conditions.join(' AND ');
      const sorts = { 'created-desc': 'created_at DESC, id DESC', 'created-asc': 'created_at ASC, id ASC', 'name-asc': 'full_name ASC, id ASC', 'name-desc': 'full_name DESC, id DESC' };
      const [count] = await pool.execute('SELECT COUNT(*) AS total FROM users' + where, values);
      const [rows] = await pool.query('SELECT id, full_name, phone, email, role, status, created_at FROM users' + where + ' ORDER BY ' + sorts[filters.sort] + ' LIMIT ? OFFSET ?', [...values, filters.limit, (filters.page - 1) * filters.limit]);
      return adminListPage(rows.map(row => userDto(row)), count[0].total, filters);
    },
    async get(id) {
      return readCustomer(pool, id);
    },
    async update(id, patch) {
      const connection = await pool.getConnection();
      let active = false, commitSent = false, discard = false;
      const unknown = () => {
        discard = true;
        try { connection.destroy(); } catch { /* Never return an unsafe session to the pool. */ }
        return new HttpError(503, 'USER_PROFILE_OUTCOME_UNKNOWN', 'Chưa xác nhận được cập nhật hồ sơ. Tải lại hồ sơ để đối chiếu trước khi thử lại.');
      };
      try {
        await connection.beginTransaction();
        active = true;
        const [rows] = await connection.execute('SELECT email FROM users WHERE id = ? AND role = ? AND status = ? FOR UPDATE', [id, 'CUSTOMER', 'ACTIVE']);
        if (!rows[0]) throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản.');
        await connection.execute('UPDATE users SET full_name = ?, phone = ?, email = ? WHERE id = ?', [patch.name, patch.phone, patch.email === undefined ? rows[0].email : patch.email, id]);
        const result = await readCustomer(connection, id);
        if (!result) throw new HttpError(503, 'USER_PROFILE_DATA_INVALID', 'Chưa đối chiếu được hồ sơ đã cập nhật.');
        commitSent = true;
        await connection.commit();
        active = false;
        return result;
      } catch (error) {
        if (!active || commitSent) throw unknown();
        try { await connection.rollback(); } catch { throw unknown(); }
        if (error.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'ACCOUNT_EXISTS', 'Số điện thoại hoặc email đã được sử dụng.');
        throw error;
      } finally { if (!discard) connection.release(); }
    },
  };
}

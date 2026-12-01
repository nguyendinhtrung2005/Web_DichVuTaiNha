import { HttpError } from '../../shared/http.js';

const schemaColumns = {
  product_orders: ['id', 'customer_id', 'request_key', 'request_hash', 'items_request', 'contact_snapshot', 'status', 'total_amount', 'created_at', 'updated_at'],
  product_order_items: ['id', 'product_order_id', 'product_id', 'product_name_snapshot', 'product_code_snapshot', 'unit_snapshot', 'quantity', 'unit_price', 'line_total'],
};
export async function currentProductOrderSchema(pool) {
  const checks = await Promise.all(Object.entries(schemaColumns).map(async ([table, columns]) => {
    const [rows] = await pool.execute(
      'SELECT COUNT(DISTINCT column_name) AS present FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name IN (' + columns.map(() => '?').join(',') + ')', [table, ...columns]);
    return Number(rows[0]?.present) === columns.length;
  }));
  return checks.every(Boolean);
}

export function createProductOrderAdminReader(pool, decode, requireSchema) {
  const escapeLike = value => '%' + value.replace(/[!%_]/g, character => '!' + character) + '%';
  async function hydrate(rows) {
    if (!rows.length) return [];
    const ids = rows.map(row => String(row.id));
    const [items] = await pool.execute('SELECT id, product_order_id, product_id, product_name_snapshot, product_code_snapshot, unit_snapshot, quantity, unit_price, line_total FROM product_order_items WHERE product_order_id IN (' + ids.map(() => '?').join(',') + ') ORDER BY id', ids);
    return rows.map(row => {
      const details = items.filter(item => String(item.product_order_id) === String(row.id));
      const order = decode(row, details);
      if (details.some(item => !Number.isFinite(Number(item.line_total)) || Math.round(Number(item.line_total) * 100) !== Math.round(Number(item.unit_price) * 100) * Number(item.quantity))) throw new HttpError(503, 'INVALID_ORDER_DATA', 'Chi tiết tiền của đơn sản phẩm không nhất quán.');
      return {
        id: order.id, customerId: order.customerId, customerName: row.customer_name ?? null,
        status: String(row.status), recipientName: order.contact.name, recipientPhone: order.contact.phone,
        deliveryAddress: order.contact.address ?? '', note: order.contact.note ?? '',
        totalAmount: order.total, createdAt: order.createdAt, updatedAt: order.updatedAt,
        completedAt: null, cancelledAt: null, itemCount: details.length,
        items: details.map((item, index) => ({ id: String(item.id), productId: String(item.product_id), name: order.items[index].name, unit: order.items[index].unit, unitPrice: order.items[index].unitPrice, quantity: order.items[index].quantity, lineTotal: Number(item.line_total) })),
        payment: order.payment, errorCode: order.errorCode,
        capabilities: { statusMutation: false, reason: 'Hoàn tất và hủy đơn hiện chưa được hỗ trợ. Đơn, thanh toán và tồn kho được giữ nguyên.' },
      };
    });
  }
  return {
    async list({ page, pageSize, search = '', status }) {
      await requireSchema();
      const conditions = [], values = [];
      if (status) { conditions.push('po.status = ?'); values.push(status); }
      if (search) { conditions.push('(CAST(po.id AS CHAR) LIKE ? ESCAPE \'!\' OR u.full_name LIKE ? ESCAPE \'!\' OR JSON_UNQUOTE(JSON_EXTRACT(po.contact_snapshot, \'$.phone\')) LIKE ? ESCAPE \'!\')'); values.push(...Array(3).fill(escapeLike(search))); }
      const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
      const from = ' FROM product_orders po LEFT JOIN users u ON u.id = po.customer_id';
      const [count] = await pool.execute('SELECT COUNT(*) AS total' + from + where, values);
      const [rows] = await pool.query('SELECT po.*, u.full_name AS customer_name' + from + where + ' ORDER BY po.id DESC LIMIT ? OFFSET ?', [...values, pageSize, (page - 1) * pageSize]);
      return { items: await hydrate(rows), total: Number(count[0].total), page, pageSize, capabilities: { statusMutation: false } };
    },
    async get(id) {
      await requireSchema();
      const [rows] = await pool.execute('SELECT po.*, u.full_name AS customer_name FROM product_orders po LEFT JOIN users u ON u.id = po.customer_id WHERE po.id = ?', [id]);
      return (await hydrate(rows))[0] ?? null;
    },
  };
}

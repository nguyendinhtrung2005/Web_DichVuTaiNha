import {createModeration} from './moderation.js';
import { adminListPage, literalLike } from '../../shared/admin-list.js';
import { HttpError } from '../../shared/http.js';

// An APPROVED row alone is insufficient: tie it to its exact committed Admin audit.
const publicApproval="EXISTS (SELECT 1 FROM review_moderation m JOIN admin_change_receipts ar ON ar.operation_id=m.decision_operation_id WHERE m.review_id=reviews.id AND m.state='APPROVED' AND ar.state='COMMITTED' AND ar.resource_kind='review' AND ar.action='review.decide' AND ar.resource_id=m.review_id AND ar.actor_user_id=m.decided_by AND JSON_UNQUOTE(JSON_EXTRACT(ar.result_json,'$.status'))='APPROVED' AND JSON_UNQUOTE(JSON_EXTRACT(ar.result_json,'$.operationId'))=ar.operation_id AND JSON_UNQUOTE(JSON_EXTRACT(ar.result_json,'$.version'))=ar.after_version)";
const select = 'SELECT id, booking_id, employee_id, rating, comment, created_at FROM reviews';
function reviewDto(row, order) {
  const rating = Number(row.rating);
  const created = new Date(row.created_at);
  if (!order || row.created_at === null || row.created_at === undefined || !Number.isInteger(rating) || rating < 1 || rating > 5 || !Number.isFinite(created.getTime())) {
    throw new HttpError(503, 'INVALID_REVIEW_DATA', 'Dữ liệu đánh giá chưa hợp lệ.');
  }
  return {
    id: String(row.id), orderId: String(row.booking_id), customerId: String(order.customerId),
    staffId: String(row.employee_id), serviceId: String(order.serviceId), rating,
    comment: row.comment, createdAt: created.toISOString(),
  };
}

export function createRepository(pool,options={}) {
  const admin=createModeration(pool,options.admin??{});
  return {
    admin,
    async listAdmin(filters) {
      const conditions = [], values = [];
      if (filters.q) { conditions.push("(comment LIKE ? ESCAPE '!' OR CAST(booking_id AS CHAR) LIKE ? ESCAPE '!')"); values.push(literalLike(filters.q), literalLike(filters.q)); }
      for (const [key, column] of [['rating', 'rating'], ['bookingId', 'booking_id'], ['employeeId', 'employee_id']]) {
        if (filters[key]) { conditions.push(column + ' = ?'); values.push(filters[key]); }
      }
      const moderated=await admin.available();
      if(filters.moderation){if(!moderated)throw new HttpError(503,'REVIEW_MODERATION_SCHEMA_NOT_READY','Chưa có trạng thái duyệt trên máy chủ.');if(filters.moderation==='PENDING')conditions.push("NOT EXISTS (SELECT 1 FROM review_moderation WHERE review_id=reviews.id AND state<>'PENDING')");else{conditions.push("(SELECT state FROM review_moderation WHERE review_id=reviews.id)=?");values.push(filters.moderation);}}
      const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
      const sorts = { 'created-desc': 'created_at DESC, id DESC', 'created-asc': 'created_at ASC, id ASC', 'rating-desc': 'rating DESC, id DESC', 'rating-asc': 'rating ASC, id ASC' };
      const [count] = await pool.execute('SELECT COUNT(*) AS total FROM reviews' + where, values);
      const [rows] = await pool.query(select + where + ' ORDER BY ' + sorts[filters.sort] + ' LIMIT ? OFFSET ?', [...values, filters.limit, (filters.page - 1) * filters.limit]);
      const items = rows.map(row => {
        const rating = Number(row.rating), created = new Date(row.created_at);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5 || row.created_at == null || !Number.isFinite(created.getTime())) throw new HttpError(503, 'INVALID_REVIEW_DATA', 'Dữ liệu đánh giá chưa hợp lệ.');
        // employeeId belongs to employees.id; never label it as users.id or invent a second rating.
        return { id: String(row.id), bookingId: String(row.booking_id), employeeId: String(row.employee_id), rating, comment: row.comment, createdAt: created.toISOString() };
      });
      const[states]=moderated&&items.length?await pool.execute('SELECT review_id,state FROM review_moderation WHERE review_id IN ('+items.map(()=>'?').join(',')+')',items.map(r=>r.id)):[[]];for(const item of items){const m=states.find(s=>String(s.review_id)===item.id);item.moderationState=m?.state??null;item.legacyUnmoderated=!m;}
      const page=adminListPage(items,count[0].total,filters);return{...page,capabilities:{...page.capabilities,moderationReadable:moderated}};
    },
    async summarizeBookings(bookingIds) {
      if (!bookingIds.length) return { count: 0, ratingSum: 0 };
      if(!await admin.available())return{count:0,ratingSum:0};
      const visible=' AND '+publicApproval;
      const [rows] = await pool.execute(
        `SELECT COUNT(*) AS count, COALESCE(SUM(rating), 0) AS ratingSum, MIN(rating) AS minRating, MAX(rating) AS maxRating
         FROM reviews WHERE booking_id IN (${bookingIds.map(() => '?').join(',')})${visible}`, bookingIds,
      );
      const count = Number(rows[0]?.count), ratingSum = Number(rows[0]?.ratingSum);
      if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(ratingSum) || ratingSum < count || ratingSum > count * 5
        || (count > 0 && (Number(rows[0].minRating) < 1 || Number(rows[0].maxRating) > 5))) {
        throw new HttpError(503, 'INVALID_REVIEW_DATA', 'Chưa thể tổng hợp điểm đánh giá.');
      }
      return { count, ratingSum };
    },
    async list(orders, { page, limit }) {
      const byId = new Map(orders.map((order) => [String(order.id), order]));
      if (!byId.size) return { items: [], total: 0, page, limit };
      const ids = [...byId.keys()];
      const where = ` WHERE booking_id IN (${ids.map(() => '?').join(',')})`;
      const [count] = await pool.execute(`SELECT COUNT(*) AS total FROM reviews${where}`, ids);
      const [rows] = await pool.query(`${select}${where} ORDER BY id DESC LIMIT ? OFFSET ?`, [...ids, limit, (page - 1) * limit]);
      const items=rows.map((row)=>reviewDto(row,byId.get(String(row.booking_id))));
      const[states]=await admin.available()&&items.length?await pool.execute('SELECT review_id,state FROM review_moderation WHERE review_id IN ('+items.map(()=>'?').join(',')+')',items.map(r=>r.id)):[[]];for(const item of items){const m=states.find(s=>String(s.review_id)===item.id);item.moderationState=m?.state??null;item.legacyUnmoderated=!m;}
      return { items, total:Number(count[0].total), page, limit };
    },
    async create(order, { rating, comment }) {
      if (order.status !== 'completed' || !order.staffId) throw new HttpError(422, 'REVIEW_NOT_ALLOWED', 'Đơn chưa đủ điều kiện đánh giá.');
      const moderated=await admin.available();if(!moderated)throw new HttpError(503,'REVIEW_MODERATION_SCHEMA_NOT_READY','Cấu trúc duyệt đánh giá chưa sẵn sàng.');const initialState=await admin.initialState();
      const connection = await pool.getConnection();
      let transaction=false,commitAttempted=false;
      let locked = false;
      let destroyed = false;
      // The schema's unique key is per employee. This service-owned advisory lock also
      // serializes a review for the same booking if its representative employee changes.
      // SHA2 keeps the database-qualified lock name within MySQL's 64-character limit.
      const lockName = "SHA2(CONCAT(DATABASE(), ':customer-review:', ?), 256)";
      try {
        const [locks] = await connection.execute(`SELECT GET_LOCK(${lockName}, 2) AS acquired`, [order.id]);
        if (Number(locks[0]?.acquired) !== 1) throw new HttpError(503, 'REVIEW_BUSY', 'Đánh giá đang được xử lý. Vui lòng tải lại danh sách trước khi thử lại.');
        locked = true;
        if(moderated){await connection.beginTransaction();transaction=true;}
        const [existing] = await connection.execute('SELECT id FROM reviews WHERE booking_id = ? LIMIT 1', [order.id]);
        if (existing.length) throw new HttpError(409, 'REVIEW_ALREADY_EXISTS', 'Đơn này đã được đánh giá.');
        const [result] = await connection.execute(
          'INSERT INTO reviews (booking_id, employee_id, rating, comment) VALUES (?, ?, ?, ?)',
          [order.id, order.staffId, rating, comment],
        );
        if(moderated)await connection.execute('INSERT INTO review_moderation(review_id,state,revision) VALUES(?,?,1)',[String(result.insertId),initialState]);
        const [rows] = await connection.execute(`${select} WHERE id = ?`, [String(result.insertId)]);
        if (!rows[0]) throw new HttpError(503, 'REVIEW_NOT_READABLE', 'Đánh giá đã ghi nhưng chưa thể đọc lại. Vui lòng tải lại danh sách.');
        const dto=reviewDto(rows[0],order);if(moderated){commitAttempted=true;await connection.commit();commitAttempted=false;transaction=false;dto.moderationState=initialState;}return dto;
      } catch (error) {
        if(commitAttempted){connection.destroy();destroyed=true;throw new HttpError(503,'REVIEW_COMMIT_OUTCOME_UNKNOWN','Chưa xác nhận được đánh giá. Tải lại lịch sử trước khi gửi lại.');}
        if(transaction){try{await connection.rollback()}catch{connection.destroy();destroyed=true;throw new HttpError(503,'REVIEW_ROLLBACK_UNCONFIRMED','Chưa thể xác nhận rollback.');}}
        if (error.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'REVIEW_ALREADY_EXISTS', 'Đơn này đã được đánh giá.');
        throw error;
      } finally {
        if (locked&&!destroyed) {
          try {
            const [released] = await connection.execute(`SELECT RELEASE_LOCK(${lockName}) AS released`, [order.id]);
            if (Number(released[0]?.released) !== 1) throw new Error('review lock not released');
          } catch {
            // Closing the session releases its advisory lock; never return a locked
            // connection to the pool, including when the database connection fails.
            connection.destroy();
            destroyed = true;
          }
        }
        if (!destroyed) connection.release();
      }
    },
    async listProductOrderReviews(orderId, customerId) {
      const [rows] = await pool.execute(
        `SELECT id, product_order_id, product_id, customer_id, rating, comment, created_at
         FROM product_reviews WHERE product_order_id = ? AND customer_id = ? ORDER BY id DESC`,
        [orderId, customerId],
      );
      return rows.map((row) => ({
        id: String(row.id),
        productOrderId: String(row.product_order_id),
        productId: String(row.product_id),
        customerId: String(row.customer_id),
        rating: Number(row.rating),
        comment: row.comment,
        createdAt: new Date(row.created_at).toISOString(),
      }));
    },
    async createProductReview({ orderId, productId, customerId, rating, comment }) {
      try {
        const [result] = await pool.execute(
          'INSERT INTO product_reviews (product_order_id, product_id, customer_id, rating, comment) VALUES (?, ?, ?, ?, ?)',
          [orderId, productId, customerId, rating, comment],
        );
        const [rows] = await pool.execute(
          'SELECT id, product_order_id, product_id, customer_id, rating, comment, created_at FROM product_reviews WHERE id = ?',
          [String(result.insertId)],
        );
        const row = rows[0];
        return {
          id: String(row.id),
          productOrderId: String(row.product_order_id),
          productId: String(row.product_id),
          customerId: String(row.customer_id),
          rating: Number(row.rating),
          comment: row.comment,
          createdAt: new Date(row.created_at).toISOString(),
        };
      } catch (error) {
        if (error?.code === 'ER_DUP_ENTRY') {
          throw new HttpError(409, 'REVIEW_ALREADY_EXISTS', 'Sản phẩm trong đơn này đã được đánh giá.');
        }
        throw error;
      }
    },
    async productSummary(productId) {
      const [agg] = await pool.execute(
        'SELECT COUNT(*) AS count, COALESCE(SUM(rating), 0) AS ratingSum FROM product_reviews WHERE product_id = ?',
        [productId],
      );
      const count = Number(agg[0]?.count ?? 0);
      const ratingSum = Number(agg[0]?.ratingSum ?? 0);
      const [rows] = await pool.execute(
        `SELECT r.id, r.product_order_id, r.product_id, r.rating, r.comment, r.created_at, u.full_name AS customer_name
         FROM product_reviews r LEFT JOIN users u ON u.id = r.customer_id
         WHERE r.product_id = ? ORDER BY r.created_at DESC, r.id DESC LIMIT 20`,
        [productId],
      );
      return {
        productId: String(productId),
        count,
        ratingAvg: count > 0 ? Math.round((ratingSum / count) * 10) / 10 : 0,
        items: rows.map((row) => ({
          id: String(row.id),
          productOrderId: String(row.product_order_id),
          productId: String(row.product_id),
          customerName: row.customer_name || 'Khách hàng',
          rating: Number(row.rating),
          comment: row.comment,
          createdAt: new Date(row.created_at).toISOString(),
        })),
      };
    },
  };
}

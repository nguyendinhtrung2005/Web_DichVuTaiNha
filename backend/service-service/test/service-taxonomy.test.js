import test from 'node:test';
import assert from 'node:assert/strict';
import { serviceGroup, serviceGroupSql } from '../src/service-taxonomy.js';

test('canonical category names define the four groups even when legacy customer config disagrees', () => {
  const cases = [
    ['Vệ sinh phòng trọ', 'Dọn phòng', { group: 've-sinh', cleaningType: 'nha-gia-dinh' }, 've-sinh-phong-tro'],
    ['Vệ sinh nhà ở', 'Tổng vệ sinh sau xây dựng', null, 've-sinh-nha-o'],
    ['Chăm sóc', 'Giặt ghế sofa', { group: 'bao-duong' }, 'cham-soc'],
    ['Bảo dưỡng', 'Vệ sinh máy lạnh', null, 'bao-duong'],
  ];
  for (const [category, name, config, expected] of cases) {
    assert.equal(serviceGroup(category, name, config), expected);
  }
});

test('legacy catalog records resolve to the new taxonomy without requiring migration of config JSON', () => {
  assert.equal(serviceGroup('Tổng vệ sinh chuyên sâu', 'Sau xây dựng', { group: 've-sinh' }), 've-sinh-nha-o');
  assert.equal(serviceGroup('Thiết bị & nội thất', 'Giặt ghế sofa', null), 'cham-soc');
  assert.equal(serviceGroup('Thiết bị & nội thất', 'Vệ sinh máy giặt', null), 'bao-duong');
  assert.equal(serviceGroup('Danh mục cũ', 'Vệ sinh phòng trọ', null), 've-sinh-phong-tro');
});

test('SQL catalog filters recognize the same four groups and legacy config values', () => {
  const sql = serviceGroupSql(true);
  for (const group of ['ve-sinh-phong-tro', 've-sinh-nha-o', 'cham-soc', 'bao-duong']) assert.ok(sql.includes(group));
  assert.match(sql, /JSON_EXTRACT\(s\.customer_config, '\$\.cleaningType'\)/);
});

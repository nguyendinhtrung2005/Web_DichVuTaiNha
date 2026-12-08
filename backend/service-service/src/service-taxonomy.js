export const groupNames = {
  've-sinh-phong-tro': 'Vệ sinh phòng trọ',
  've-sinh-nha-o': 'Vệ sinh nhà ở',
  'cham-soc': 'Chăm sóc',
  'bao-duong': 'Bảo dưỡng',
};
export const groups = new Set(Object.keys(groupNames));
const canonicalGroups = new Map([
  ['ve sinh phong tro', 've-sinh-phong-tro'],
  ['ve sinh nha o', 've-sinh-nha-o'],
  ['cham soc', 'cham-soc'],
  ['bao duong', 'bao-duong'],
]);

export function normalized(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd')
    .toLowerCase().replace(/[\s_-]+/g, ' ');
}

function configuredGroup(config) {
  if (!config) return undefined;
  if (config.group === 've-sinh') return config.cleaningType === 'phong-tro' ? 've-sinh-phong-tro' : 've-sinh-nha-o';
  if (config.group === 'cham-soc' || config.group === 'bao-duong') return config.group;
  return groups.has(config.group) ? config.group : undefined;
}

export function serviceGroup(categoryName, name, config) {
  const category = normalized(categoryName);
  const canonical = canonicalGroups.get(category);
  if (canonical) return canonical;
  const configured = configuredGroup(config);
  if (configured) return configured;
  const source = normalized(categoryName + ' ' + name);
  if (source.includes('phong tro')) return 've-sinh-phong-tro';
  if (source.includes('sofa') || source.includes('cham soc')) return 'cham-soc';
  if (source.includes('bao duong') || source.includes('thiet bi') || source.includes('may lanh') || source.includes('may giat')) return 'bao-duong';
  return 've-sinh-nha-o';
}

export function cleaningTypeForGroup(group) {
  if (group === 've-sinh-phong-tro') return 'phong-tro';
  if (group === 've-sinh-nha-o') return 'nha-gia-dinh';
  return undefined;
}

const categorySql = "REGEXP_REPLACE(REPLACE(LOWER(c.name), 'đ', 'd'), '[[:space:]_-]+', ' ') COLLATE utf8mb4_unicode_ci";
const sourceSql = "REGEXP_REPLACE(REPLACE(LOWER(CONCAT_WS(' ', c.name, s.name)), 'đ', 'd'), '[[:space:]_-]+', ' ') COLLATE utf8mb4_unicode_ci";
const canonicalGroupSql = `CASE ${categorySql}
  WHEN 've sinh phong tro' THEN 've-sinh-phong-tro'
  WHEN 've sinh nha o' THEN 've-sinh-nha-o'
  WHEN 'cham soc' THEN 'cham-soc'
  WHEN 'bao duong' THEN 'bao-duong'
  ELSE NULL END`;
const inferredGroupSql = `CASE
  WHEN ${sourceSql} LIKE '%phong tro%' THEN 've-sinh-phong-tro'
  WHEN ${sourceSql} LIKE '%sofa%' OR ${sourceSql} LIKE '%cham soc%' THEN 'cham-soc'
  WHEN ${sourceSql} LIKE '%bao duong%' OR ${sourceSql} LIKE '%thiet bi%' OR ${sourceSql} LIKE '%may lanh%' OR ${sourceSql} LIKE '%may giat%' THEN 'bao-duong'
  ELSE 've-sinh-nha-o' END`;

export function serviceGroupSql(hasConfig) {
  const configured = hasConfig ? `CASE
    WHEN JSON_UNQUOTE(JSON_EXTRACT(s.customer_config, '$.group')) = 've-sinh'
      AND JSON_UNQUOTE(JSON_EXTRACT(s.customer_config, '$.cleaningType')) = 'phong-tro' THEN 've-sinh-phong-tro'
    WHEN JSON_UNQUOTE(JSON_EXTRACT(s.customer_config, '$.group')) = 've-sinh' THEN 've-sinh-nha-o'
    WHEN JSON_UNQUOTE(JSON_EXTRACT(s.customer_config, '$.group')) IN ('cham-soc', 'bao-duong', 've-sinh-phong-tro', 've-sinh-nha-o') THEN JSON_UNQUOTE(JSON_EXTRACT(s.customer_config, '$.group'))
    ELSE NULL END` : 'NULL';
  return `COALESCE(${canonicalGroupSql}, ${configured}, ${inferredGroupSql})`;
}

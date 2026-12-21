import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { checkpointConfiguration } from '../scripts/checkpoint-configuration.mjs';

test('checkpoint config binds only classic loopback3310 and disables X without shared paths', () => {
  const root=path.join(os.tmpdir(),'cleanhome-config-unit');
  const config = checkpointConfiguration(root,{mysqlBaseDirectory:path.join(root,'synthetic-mysql-install')});
  assert.match(config, /^port=3310$/m); assert.match(config, /^bind-address=127\.0\.0\.1$/m); assert.match(config, /^mysqlx=OFF$/m);
  for (const key of ['datadir', 'pid-file', 'log-error', 'tmpdir']) assert.ok(config.split('\n').some(line=>line.startsWith(key+'="'+root.replaceAll('\\','/')+'/backend/.private/mysql-3310/')));
  assert.doesNotMatch(config, /3306|33060|backend\.private|password|init-file|plugin-load|!include/);
  assert.match(config, /^max-connections=20$/m); assert.match(config, /^innodb-buffer-pool-size=64M$/m);
});

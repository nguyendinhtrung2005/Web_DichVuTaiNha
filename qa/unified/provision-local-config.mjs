// Private disposable QA storage; never reads an existing repository .env or database secret.
import { mkdir, readdir, writeFile, statfs } from 'node:fs/promises';
import { randomBytes, randomUUID, generateKeyPairSync } from 'node:crypto';
import path from 'node:path';
const root = 'E:/CleanHome_Unified_QA';
if ((await readdir(root)).length !== 0) throw new Error('QA_STORAGE_NOT_EMPTY');
const c = await statfs('C:/'), e = await statfs('E:/');
const baseline = { at: new Date().toISOString(), cFree: c.bavail*c.bsize, eFree: e.bavail*e.bsize, maximumCDrop: 512*1024*1024 };
if (baseline.eFree < 3*1024**3) throw new Error('QA_STORAGE_TOO_LOW');
for (const dir of ['config','mysql/data','mysql/logs','temp','cache/npm','logs','reports','backups']) await mkdir(path.join(root,dir),{recursive:true});
const secret = { version:1, instanceId:randomUUID(), rootPassword:randomBytes(36).toString('base64url'), appUser:'cleanhome_qa', appPassword:randomBytes(36).toString('base64url'), internalToken:randomBytes(36).toString('base64url'), sessionKey:randomBytes(32).toString('hex'), callerTokens:Object.fromEntries(['auth','user','catalog','order','staff','payment','review','gateway'].map(name=>[name,randomBytes(36).toString('base64url')])) };
const settings = { version:1, purpose:'cleanhome-unified-disposable-qa', instanceId:secret.instanceId, root, database:'cleanhome_unified_qa_20261123', host:'127.0.0.1', mysqlPort:3309, ports:{gateway:4300,auth:4301,user:4302,catalog:4303,order:4304,staff:4305,payment:4306,review:4307,nativeAuth:4311,nativeOrder:4313,nativeStaff:4315,customerFrontend:3401,staffFrontend:3402,adminFrontend:3403}, automationEnabled:false, refreshEnabled:false };
const bootstrapSql = [
  "ALTER USER 'root'@'localhost' IDENTIFIED BY '"+secret.rootPassword+"';",
  "CREATE USER IF NOT EXISTS 'root'@'127.0.0.1' IDENTIFIED BY '"+secret.rootPassword+"';",
  "GRANT ALL PRIVILEGES ON *.* TO 'root'@'127.0.0.1' WITH GRANT OPTION;"
].join(String.fromCharCode(10))+String.fromCharCode(10);
const keys=generateKeyPairSync('rsa',{modulusLength:2048});
for(const [file,value] of [['config/database-secret.json',JSON.stringify(secret)],['config/settings.json',JSON.stringify(settings,null,2)],['config/disk-baseline.json',JSON.stringify(baseline,null,2)],['config/jwt-private.pem',keys.privateKey.export({format:'pem',type:'pkcs8'})],['config/jwt-public.pem',keys.publicKey.export({format:'pem',type:'spki'})],['config/bootstrap-root.sql',bootstrapSql]]) await writeFile(path.join(root,file),value,{flag:'wx',mode:0o600});
const ini = ['[mysqld]','basedir=C:/Program Files/MySQL/MySQL Server 9.6','datadir='+root+'/mysql/data','port=3309','bind-address=127.0.0.1','mysqlx=0','skip-log-bin','skip-name-resolve','general-log=OFF','slow-query-log=OFF','log-error='+root+'/mysql/logs/mysql-error.log','tmpdir='+root+'/temp','innodb-buffer-pool-size=64M','innodb-log-buffer-size=8M','innodb-redo-log-capacity=64M','max-connections=24','table-open-cache=128','table-definition-cache=400','tmp-table-size=4M','max-heap-table-size=4M','performance-schema=OFF','character-set-server=utf8mb4','collation-server=utf8mb4_unicode_ci'].join('\n')+'\n';
await writeFile(root+'/config/my.ini',ini,{flag:'wx',mode:0o600});
console.log(JSON.stringify({status:'CONFIGURED',root,mysqlPort:3309,database:settings.database,secretsPrinted:false,diskBaseline:baseline}));

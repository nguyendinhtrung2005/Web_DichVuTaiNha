import path from 'node:path';

/** Offline config rendering. The binary installation must be supplied, never discovered. */
export function checkpointConfiguration(projectRoot,{mysqlBaseDirectory}={}){
  if(typeof projectRoot!=='string'||!path.isAbsolute(projectRoot)||typeof mysqlBaseDirectory!=='string'||(!path.isAbsolute(mysqlBaseDirectory)&&!path.win32.isAbsolute(mysqlBaseDirectory))
    ||/[\r\n\0"!]/.test(projectRoot+mysqlBaseDirectory))throw Object.assign(Error('EXPLICIT_MYSQL_INSTALLATION_REQUIRED'),{code:'EXPLICIT_MYSQL_INSTALLATION_REQUIRED'});
  const location=path.resolve(projectRoot,'backend/.private/mysql-3310').replaceAll('\\','/');
  return '[mysqld]\n'+[
    `basedir="${mysqlBaseDirectory.replaceAll('\\','/')}"`,`datadir="${location}/data"`,'port=3310','bind-address=127.0.0.1','mysqlx=OFF',
    `pid-file="${location}/mysql.pid"`,`log-error="${location}/logs/mysql-error.log"`,`tmpdir="${location}/tmp"`,
    'innodb-buffer-pool-size=64M','max-connections=20','local-infile=OFF','skip-log-bin',
  ].join('\n')+'\n';
}

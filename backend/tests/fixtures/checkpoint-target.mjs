import os from 'node:os';
import path from 'node:path';

// Synthetic metadata for fake connections only. No private profile or real instance.
export const unitTarget=Object.freeze({host:'127.0.0.1',port:3310,database:'cleanhome_team_local',serverUuid:'00000000-0000-4000-8000-000000000001',dataDirectory:path.join(os.tmpdir(),'cleanhome-synthetic-checkpoint','backend','.private','mysql-3310','data')});

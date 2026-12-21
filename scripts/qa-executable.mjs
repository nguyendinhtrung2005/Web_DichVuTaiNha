import fs from 'node:fs';
import path from 'node:path';

const names={chrome:['chrome.exe','chrome','google-chrome','chromium','chromium-browser','Google Chrome'],mysqldump:['mysqldump.exe','mysqldump']};
const fail=(kind,reason)=>{throw Object.assign(Error(`QA executable ${kind}: ${reason}; configure an absolute executable path`),{code:'QA_EXECUTABLE_'+reason.toUpperCase()});};

/** Resolve a file only. Never invokes it, searches PATH or discovers a database. */
export function resolveQaExecutable(kind,{configured,env=process.env,platform=process.platform,fileSystem=fs}={}){
  if(!Object.hasOwn(names,kind))fail('unknown','unsupported');
  const p=platform==='win32'?path.win32:path;
  const absolute=value=>typeof value==='string'&&p.isAbsolute(value)&&(platform!=='win32'||/^[a-z]:[\\/]/i.test(value));
  const explicit=configured??(kind==='chrome'?env.STAFF_BFF_CHROME_PATH??env.CLEANHOME_CHROME_PATH:env.CLEANHOME_MYSQLDUMP_PATH);
  if(explicit!==undefined&&(!absolute(explicit)||/^[\\/]{2}|[\r\n\0]/.test(explicit)))fail(kind,'invalid');
  // Only Chrome has installation-location discovery. MySQL clients require explicit configuration.
  const candidates=explicit!==undefined?[explicit]:kind==='chrome'?(platform==='win32'
    ?[env.ProgramFiles,env['ProgramFiles(x86)']].filter(absolute).map(base=>p.join(base,'Google','Chrome','Application','chrome.exe'))
    :platform==='darwin'?['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']:['/opt/google/chrome/chrome','/usr/bin/chromium']):[];
  if(!candidates.length)fail(kind,'required');
  for(const candidate of candidates){
    if(!names[kind].includes(p.basename(candidate)))fail(kind,'invalid');
    try{
      let current=p.parse(candidate).root;
      for(const segment of candidate.slice(current.length).split(p.sep).filter(Boolean)){
        if(segment==='.'||segment==='..')fail(kind,'invalid');
        current=p.join(current,segment);if(fileSystem.lstatSync(current).isSymbolicLink())fail(kind,'not_regular');
      }
      if(!fileSystem.lstatSync(candidate).isFile())fail(kind,'not_regular');
      return candidate;
    }catch(error){if(error.code==='ENOENT'){if(explicit!==undefined)fail(kind,'missing');continue;}throw error;}
  }
  fail(kind,'missing');
}

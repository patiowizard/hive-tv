#!/usr/bin/env python3
"""Privately test a freshly authorized token without replacing the production token."""
import getpass
import json
import re
import shlex
import subprocess
import sys

REMOTE = r'''
import {loadConfig} from './server/config.ts';
import {writeFileSync,copyFileSync,chmodSync,existsSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
let input='';for await(const chunk of process.stdin)input+=chunk;
try {
 const {token}=JSON.parse(input);
 if(typeof token!=='string' || !/^[A-Za-z0-9._|\-]{20,8192}$/.test(token))throw new Error('invalid_token');
 const c=loadConfig();
 async function call(path){
  const res=await fetch('https://graph.instagram.com/'+(c.social?.version||'v26.0')+'/'+path,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000)});
  const data=await res.json();
  if(!res.ok || data.error){const e=new Error('instagram_request_failed');e.status=res.status;e.code=data.error?.code;throw e;}
  return data;
 }
 const profile=await call('me?fields=id,user_id,username');
 if(profile.username!=='hive.purdue' || String(profile.user_id)!=='17841427007360632')throw new Error('unexpected_account');
 const media=await call('me/media?fields=id&limit=1');
 if(!media.data?.length)throw new Error('media_access_unverified');
 let commentResult;
 try {
  const data=await call('17989076928119755/comments?fields=id,text,timestamp,username&limit=100');
  const rows=data.data||[];
  commentResult={returned:rows.length,testCommentVisible:rows.some(x=>String(x.text||'').trim().toLowerCase()==='great work guys!'),moreAvailable:!!data.paging?.next};
 } catch(e){commentResult={status:e.status,metaCode:e.code};}
 const file=join(c.stateDir,'ig_token_candidate');
 if(existsSync(file)){const backup=file+'.bak-'+Date.now();copyFileSync(file,backup);chmodSync(backup,0o600);}
 const temporary=file+'.'+randomBytes(8).toString('hex')+'.tmp';
 writeFileSync(temporary,token+'\n',{mode:0o600,flag:'wx'});renameSync(temporary,file);
 console.log(JSON.stringify({candidateSaved:true,username:profile.username,apiId:profile.id,webhookUserId:profile.user_id,comments:commentResult,productionTokenUnchanged:true}));
} catch {console.error('Candidate check failed. No token was printed and the production token was not changed.');process.exitCode=1;}
'''

def main():
    if not sys.stdin.isatty():
        print('Run this command in your own interactive terminal.',file=sys.stderr)
        return 1
    token=getpass.getpass('Fresh Instagram token (hidden): ').strip()
    if not re.fullmatch(r'[A-Za-z0-9._|\-]{20,8192}',token):
        print('That does not look like an Instagram token. Nothing was sent.',file=sys.stderr)
        return 1
    command='docker exec -i HIVE-TV node --input-type=module -e '+shlex.quote(REMOTE)
    return subprocess.run(['ssh','-o','ConnectTimeout=10','tommypurdue',command],input=json.dumps({'token':token}),text=True,check=False).returncode

if __name__=='__main__':
    try:
        raise SystemExit(main())
    except (KeyboardInterrupt,EOFError):
        print('\nCancelled.',file=sys.stderr)
        raise SystemExit(1)

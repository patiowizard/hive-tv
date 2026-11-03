import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SocialStore, matches, WEEK } from './social/store.ts';
import { InstagramClient, MetaError } from './social/meta.ts';
import { SocialService, parseEvents, validSignature } from './social/service.ts';
import { parseConfig } from './config.ts';
import { createDisplayServer } from './http.ts';
import { createSession } from './session.ts';
import { instagramMessage, privateButton, privateMessage } from '../src/lib/automation.ts';

const ACCOUNT='123', MEDIA='456', AUTHOR='789';
const NOW=1_800_000_000_000;
const event = (id='900') => ({id, accountId:ACCOUNT, mediaId:MEDIA,authorId:AUTHOR,text:'Please send GUIDE!',createdAt:NOW});
const rule = (patch: object={}) => ({name:'Guide',mediaId:MEDIA,keywords:['guide'],privateText:'Here is the guide.',link:'https://example.com/guide',publicText:'Sent!',enabled:true,priority:0,startsAt:null,endsAt:null,...patch});
const payload = (account=ACCOUNT) => ({object:'instagram',entry:[{id:account,changes:[{field:'comments',value:{id:'900',from:{id:AUTHOR},media:{id:MEDIA},text:'guide'}}]}]});

test('button rules validate limits, preserve omitted labels on old-client edits and require explicit text-mode removal', async()=>{
  const f=await fixture();try {
    const original=f.store.rules()[0]!;
    for(const patch of [{buttonLabel:'x'.repeat(21)},{buttonLabel:123},{buttonLabel:'Open',link:''},{buttonLabel:'Open',privateText:'x'.repeat(641)}])
      assert.throws(()=>f.store.save({revision:2,rule:{...original,...patch}}));
    const saved=f.store.save({revision:2,rule:{...original,buttonLabel:'Sign up'}}).rules[0]!;
    const {buttonLabel,...oldClientRule}=saved;
    assert.equal(f.store.save({revision:3,rule:oldClientRule}).rules[0]!.buttonLabel,'Sign up');
    assert.equal(f.store.save({revision:4,rule:{...saved,buttonLabel:''}}).rules[0]!.buttonLabel,'');
    assert.deepEqual(instagramMessage('Plain text'),{text:'Plain text'});
    for(const button of [{title:'Open',url:'http://example.com'},{title:'Open',url:'https://user:pass@example.com'},{title:'',url:'https://example.com'}])
      assert.throws(()=>instagramMessage('Hello',button));
  }finally{await f.close();}
});

test('button queue and simulation use one frozen message with a separate URL, preserving duplicate protection', async()=>{
  const f=await fixture();try {
    const r=f.store.save({revision:2,rule:{...f.store.rules()[0]!,buttonLabel:'Sign up'}}).rules[0]!;
    f.store.queue(event(),r);f.store.queue(event('901'),r);
    const rows=f.store.db.prepare('SELECT kind,payload FROM actions').all() as any[];
    assert.equal(rows.length,2);
    const dm=JSON.parse(rows.find(a=>a.kind==='private').payload);
    assert.equal(dm.message,privateMessage(r));assert.equal(dm.message,r.privateText);
    assert.deepEqual(dm.button,privateButton(r));
    assert.equal(JSON.parse(rows.find(a=>a.kind==='public').payload).button,undefined);
    const preview=f.store.simulate(MEDIA,'guide');assert.deepEqual(preview.button,dm.button);assert.equal(preview.privateText,dm.message);
    assert.deepEqual(f.sent,[]);
  }finally{await f.close();}
});

test('Unified button transport sends one template to comment_id on Facebook Graph, while text and public replies retain their payloads',async()=>{
  const f=await fixture();try {
    const unified={appId:'100',configId:'200',appSecret:'synthetic-parent'};
    await writeFile(join(f.dir,'instagram-unified.json'),JSON.stringify({token:'synthetic-token',accountId:ACCOUNT,username:'hive.purdue',businessId:'400',appId:'100',configId:'200',connectedAt:123}),{mode:0o600});
    const requests:{url:string;body:any}[]=[];
    const request:typeof fetch=async(url,init)=>{assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer synthetic-token');requests.push({url:String(url),body:JSON.parse(String(init?.body))});return new Response(JSON.stringify({message_id:'confirmed'}),{status:200});};
    const client=new InstagramClient({...f.client.config,unified},f.dir,request);
    await client.send('private','900','Welcome!',{title:'Test Drive Signup',url:'https://example.com/form'});
    assert.deepEqual(requests[0],{url:`https://graph.facebook.com/v26.0/${ACCOUNT}/messages`,body:{recipient:{comment_id:'900'},message:{attachment:{type:'template',payload:{template_type:'button',text:'Welcome!',buttons:[{type:'web_url',title:'Test Drive Signup',url:'https://example.com/form'}]}}}}});
    await client.send('private','901','Original text\nhttps://example.com/form');
    assert.deepEqual(requests[1]!.body.message,{text:'Original text\nhttps://example.com/form'});
    await client.send('public','900','Sent!');assert.deepEqual(requests[2]!.body,{message:'Sent!'});
    assert.equal(requests.length,3);
  }finally{await f.close();}
});

test('worker passes the frozen button only to the DM and acknowledges only after confirmation',async()=>{
  const f=await fixture();try {
    f.store.save({revision:2,rule:{...f.store.rules()[0]!,buttonLabel:'Sign up'}});
    const sent:any[]=[];f.client.send=async(kind,id,message,button)=>{sent.push({kind,id,message,button});return {id:'confirmed'};};
    f.store.ingest([event()]);await f.service.tick();
    assert.deepEqual(sent.map(s=>s.kind),['private','public']);assert.equal(sent[0].button.title,'Sign up');assert.equal(sent[1].button,undefined);
    assert.equal(f.store.snapshot().activity.filter(a=>a.status==='sent').length,2);
  }finally{await f.close();}
});

test('rejected or uncertain button sends never fall back to a second message or post a public acknowledgment',async()=>{
  for(const failure of [new MetaError(400,100),new Error('timeout')]) {
    const f=await fixture();try {
      f.store.save({revision:2,rule:{...f.store.rules()[0]!,buttonLabel:'Sign up'}});
      let calls=0;f.client.send=async()=>{calls++;throw failure;};f.store.ingest([event()]);await f.service.tick();await f.service.tick();
      assert.equal(calls,1);assert.equal(f.store.snapshot().activity.find(a=>a.kind==='public')!.status,'skipped');
      assert.equal(f.store.snapshot().activity.find(a=>a.kind==='private')!.status,failure instanceof MetaError?'failed':'unknown');
    }finally{await f.close();}
  }
});
async function fixture(sendsAllowed=true) {
  const dir=await mkdtemp(join(tmpdir(),'hive-social-'));let now=NOW;
  const store=new SocialStore(dir,()=>now); const sent: string[]=[];
  const client=new InstagramClient({accountId:ACCOUNT,appSecret:'synthetic-secret',verifyToken:'synthetic-verify',sendsAllowed,version:'v26.0'},dir);
  client.call=async()=>({id:ACCOUNT});
  client.comment=async(id)=>({id,text:'guide',from:{id:AUTHOR},timestamp:new Date(now).toISOString(),media:{id:MEDIA}});
  client.ownedMedia=async()=>true;
  client.send=async(kind,id)=>{sent.push(`${kind}:${id}`);return {id:'confirmed'};};
  const service=new SocialService(store,client);
  store.save({revision:0,rule:rule()});store.pause(1,false);
  return {dir,store,client,service,sent,advance:(ms:number)=>{now+=ms;},close:async()=>{await service.close();await rm(dir,{recursive:true,force:true});}};
}

test('keyword matching handles boundaries, phrases, Unicode, casing and literal regex characters',()=>{
  assert.equal(matches('The GUIDE!', ['guide']),true);
  assert.equal(matches('guidelines', ['guide']),false);
  assert.equal(matches('éguide', ['guide']),false);
  assert.equal(matches('send the link please', ['send the link']),true);
  assert.equal(matches('use c++ please',['c++']),true);
  assert.equal(matches('ＧＵＩＤＥ',['guide']),true);
});
test('rules validate message URLs, dates, limits and optimistic revisions',async()=>{
  const f=await fixture();try {
    assert.throws(()=>f.store.save({revision:0,rule:rule()}),/social_revision_conflict/);
    for(const patch of [{link:'javascript:alert(1)'},{link:'https://user:pass@example.com'},{startsAt:NOW,endsAt:NOW-1},{keywords:['']},{priority:101},{enabled:'true'}]) assert.throws(()=>f.store.save({revision:2,rule:rule(patch)}));
    f.store.save({revision:2,rule:rule({name:'Higher',priority:10})});
    assert.equal(f.store.choose(event())?.name,'Higher');
  } finally {await f.close();}
});
test('signature verification binds raw bytes and rejects malformed signatures; foreign accounts fail closed',()=>{
  const bytes=Buffer.from(JSON.stringify(payload()));const sign='sha256='+createHmac('sha256','secret').update(bytes).digest('hex');
  assert.equal(validSignature(bytes,sign,'secret'),true);
  assert.equal(validSignature(Buffer.concat([bytes,Buffer.from(' ')]),sign,'secret'),false);
  assert.equal(validSignature(bytes,'sha256=bad','secret'),false);
  assert.throws(()=>parseEvents(payload('999'),ACCOUNT,NOW),/foreign_account/);
  const data=payload();data.entry[0]!.changes.push({field:'comments',value:{id:'901',from:{id:ACCOUNT},media:{id:MEDIA},text:'guide'}});
  assert.equal(parseEvents(data,ACCOUNT,NOW).length,1);
});
test('duplicate webhooks and repeated comments by one person produce one DM and public reply',async()=>{
  const f=await fixture();try {
    f.store.ingest([event(),event(),event('901')]);await f.service.tick();await f.service.tick();
    assert.deepEqual(f.sent,['private:900','public:900']);
    assert.equal(f.store.snapshot().activity.filter(a=>a.status==='sent').length,2);
  }finally{await f.close();}
});
test('global pause and server send gate prevent all outgoing requests; simulation works while paused',async()=>{
  const f=await fixture(false);try {
    f.store.ingest([event()]);await f.service.tick();assert.equal(f.sent.length,0);
    f.client.config.sendsAllowed=true;f.store.pause(2,true);await f.service.tick();assert.equal(f.sent.length,0);
    assert.equal(f.store.simulate(MEDIA,'guide').matched,true);assert.equal(f.sent.length,0);
    assert.equal(f.store.snapshot().activity[0]?.status,'simulated');
  }finally{await f.close();}
});
test('old comments, nested replies, self comments, unowned media and activation boundaries cannot send',async()=>{
  for(const variant of ['old','nested','self','foreign','beforeActivation']) {
    const f=await fixture();try {
      const current={id:'900',text:'guide',from:{id:AUTHOR},timestamp:new Date(NOW).toISOString(),media:{id:MEDIA},parent_id:undefined as string|undefined};
      if(variant==='old')current.timestamp=new Date(NOW-WEEK).toISOString();
      if(variant==='beforeActivation')current.timestamp=new Date(NOW-1000).toISOString();
      if(variant==='nested')current.parent_id='100';
      if(variant==='self')current.from.id=ACCOUNT;
      if(variant==='foreign')f.client.ownedMedia=async()=>false;
      f.client.comment=async()=>current;f.store.ingest([event()]);await f.service.tick();assert.equal(f.sent.length,0,variant);
    }finally{await f.close();}
  }
});
test('a timeout becomes unknown and blocks public acknowledgment and automatic retry',async()=>{
  const f=await fixture();try {
    f.client.send=async()=>{f.sent.push('attempt');throw new Error('timeout');};f.store.ingest([event()]);await f.service.tick();await f.service.tick();
    assert.deepEqual(f.sent,['attempt']);assert.equal(f.store.snapshot().activity.find(a=>a.kind==='private')?.status,'unknown');assert.equal(f.store.snapshot().activity.find(a=>a.kind==='public')?.status,'skipped');
  }finally{await f.close();}
});
test('rate limits back off while permission failure pauses all sends',async()=>{
  const f=await fixture();try {
    let attempts=0;f.client.send=async()=>{attempts++;throw new MetaError(429);};f.store.ingest([event()]);await f.service.tick();await f.service.tick();assert.equal(attempts,1);
    f.advance(60001);f.client.send=async()=>{attempts++;throw new MetaError(403);};await f.service.tick();assert.equal(attempts,2);assert.equal(f.store.snapshot().paused,true);
  }finally{await f.close();}
});
test('restart recovers pending inbox but marks an interrupted send unknown',async()=>{
  const f=await fixture();try {
    f.store.ingest([event()]);f.store.queue(event(),f.store.rules()[0]!);f.store.db.exec("UPDATE actions SET status='sending' WHERE kind='private'");
    await f.service.close();const next=new SocialStore(f.dir,()=>NOW);
    assert.equal(next.snapshot().activity.find(a=>a.kind==='private')?.status,'unknown');
    assert.equal(next.snapshot().paused,false);assert.equal(next.rules().length,1);next.close();
  }finally{await rm(f.dir,{recursive:true,force:true});}
});
test('editing rules cancels queued copy and expiry prevents late sends',async()=>{
  const f=await fixture();try {
    f.store.queue(event(),f.store.rules()[0]!);f.store.save({revision:2,rule:{...f.store.rules()[0]!,privateText:'Updated copy'}});await f.service.tick();assert.equal(f.sent.length,0);
    assert.ok(f.store.snapshot().activity.every(a=>a.status==='skipped'));
  }finally{await f.close();}
});
test('retention removes stored message bodies while preserving deduplication tombstones',async()=>{
  const f=await fixture();try {
    f.store.ingest([event()]);await f.service.tick();f.advance(31*86400_000);f.store.prune();
    assert.ok((f.store.db.prepare('SELECT payload FROM actions').all() as any[]).every(a=>a.payload==='{}'));
    assert.equal(f.store.db.prepare('SELECT id FROM inbox').all().length,0);
    f.store.queue(event('902'),f.store.rules()[0]!);assert.equal(f.store.snapshot().activity.length,2);
  }finally{await f.close();}
});
test('HTTP separates signed public webhook, admin session and public display data',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'hive-social-http-'));await writeFile(join(dir,'index.html'),'admin shell');
  const config=parseConfig({HIVE_TV_STATE_DIR:join(dir,'state'),HIVE_ADMIN_ACCESS_KEY:'synthetic-admin-key',HIVE_INSTAGRAM_ACCOUNT_ID:ACCOUNT,HIVE_META_APP_SECRET:'secret',HIVE_META_VERIFY_TOKEN:'verify',HIVE_PUBLIC_DISPLAY:'true'});
  const server=createDisplayServer(config,null,dir,()=>NOW);await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const request=(path:string,method='GET',body?:string,headers:Record<string,string>={})=>new Promise<{status:number;body:string}>((resolve,reject)=>{
    const req=httpRequest(base+path,{method,headers:{Host:'localhost:4174',...headers}},res=>{let out='';res.on('data',c=>out+=c);res.on('end',()=>resolve({status:res.statusCode!,body:out}));});req.on('error',reject);req.end(body);
  });
  try {
    const cookie=`hive_admin=${createSession('synthetic-admin-key',NOW,'admin')}`;
    assert.equal((await request('/api/admin/social/state')).status,401);
    assert.equal((await request('/api/admin/session','GET',undefined,{Cookie:cookie})).status,200);
    assert.equal((await request('/admin/social')).body,'admin shell');
    assert.equal((await request('/api/admin/social/pause','PUT','{"paused":false}',{Cookie:cookie})).status,403);
    assert.equal((await request('/api/webhooks/instagram?hub.mode=subscribe&hub.verify_token=bad&hub.challenge=123')).status,403);
    assert.equal((await request('/api/webhooks/instagram?hub.mode=subscribe&hub.verify_token=verify&hub.challenge=123')).body,'123');
    const body=JSON.stringify(payload()),signature='sha256='+createHmac('sha256','secret').update(body).digest('hex');
    assert.equal((await request('/api/webhooks/instagram','POST',body)).status,403);
    assert.equal((await request('/api/webhooks/instagram','POST',body,{'X-Hub-Signature-256':signature})).status,200);
    const state=JSON.parse((await request('/api/admin/social/state','GET',undefined,{Cookie:cookie})).body);assert.equal(state.paused,true);assert.equal(state.sendsAllowed,false);assert.equal(state.lastWebhookAt,NOW);
    const display=await request('/api/display');assert.equal(display.status,200);assert.equal(display.body.includes('lastWebhookAt'),false);assert.equal(display.body.includes('automations'),false);
  }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));await new Promise(resolve=>setTimeout(resolve,30));await rm(dir,{recursive:true,force:true});}
});

test('comment verification retries use durable backoff and stop after five failures without sending',async()=>{
  const f=await fixture();try {
    let attempts=0;f.client.comment=async()=>{attempts++;throw new MetaError(503);};f.store.ingest([event()]);
    await f.service.tick();await f.service.tick();assert.equal(attempts,1);
    for(let i=0;i<4;i++){f.advance(20*60000);await f.service.tick();}
    assert.equal(attempts,5);assert.equal(f.sent.length,0);assert.equal(f.store.snapshot().activity[0]?.status,'failed');
    f.advance(20*60000);await f.service.tick();assert.equal(attempts,5);
  }finally{await f.close();}
});
test('connection reports verified comment access and missing subscription without exposing token or app secret',async()=>{
  const f=await fixture();try {
    await writeFile(join(f.dir,'ig_token'),'synthetic-private-token',{mode:0o600});
    const seen:string[]=[];
    const fakeFetch:typeof fetch=async(input,init)=>{
      const url=String(input);seen.push(url);assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer synthetic-private-token');
      const data=url.includes('subscribed_apps') ? {data:[]} : url.includes('/comments?') ? {data:[{id:'901'}]} : url.includes('me/media') ? {data:[{id:MEDIA}]} : {id:ACCOUNT,username:'hive.purdue'};
      return new Response(JSON.stringify(data),{status:200});
    };
    const client=new InstagramClient(f.client.config,f.dir,fakeFetch);
    const status=await client.connection('https://example.com');
    assert.equal(status.commentAccess,'verified');assert.equal(status.subscription,'missing');assert.equal(status.verifiedAccount,true);
    assert.equal(JSON.stringify(status).includes('synthetic-private-token'),false);assert.equal(JSON.stringify(status).includes('synthetic-secret'),false);
    assert.ok(seen.every(url=>!url.includes('synthetic-private-token')));
  }finally{await f.close();}
});

test('connection verifies a distinct webhook user_id against the same token profile',async()=>{
  const f=await fixture();try {
    f.client.config.webhookAccountId='17841427007360632';
    f.client.call=async(path)=>path.startsWith('me?') ? {id:ACCOUNT,user_id:'17841427007360632',username:'hive.purdue'} : {data:[]};
    assert.equal((await f.client.connection(null)).verifiedAccount,true);
    f.client.config.webhookAccountId='999';
    assert.equal((await f.client.connection(null)).verifiedAccount,false);
    assert.equal(parseEvents(payload('17841427007360632'),'17841427007360632',NOW)[0]?.accountId,'17841427007360632');
    assert.throws(()=>parseEvents(payload('999'),'17841427007360632',NOW),/foreign_account/);
  }finally{await f.close();}
});

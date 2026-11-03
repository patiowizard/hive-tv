import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { AutomationRule, SocialConnection, SocialSnapshot } from '../data/automation.ts';
import { AdminError, adminRequest, jsonRequest } from './api.ts';

type Media = { id: string; caption: string; permalink: string; mediaType: string };
type Login = { configured: boolean; connected: boolean; redirectUrl: string | null; webhookUrl: string | null; lastAttempt?: { at: number; stage: string; result: string; httpStatus?: number; metaCode?: number; metaSubcode?: number } | null };
const loginStages: Record<string,string> = { login_started:'waiting for Meta to return to this site',callback_received:'returning from Meta',validate_state:'matching the login to this browser',delivery_gate:'checking delivery is disabled',code_exchange:'exchanging the authorization code',save_candidate:'saving the authorization for troubleshooting',business_discovery:'reading the business portfolio',account_discovery:'finding the shared HIVE account',subscribe_comments:'subscribing to comments',verify_subscription:'verifying the comment subscription',save_credential:'saving the new connection',complete:'connection saved' };
const blank = (): AutomationRule => ({ id:'',name:'',mediaId:'',keywords:[],privateText:'',link:'',publicText:'',enabled:false,priority:0,startsAt:null,endsAt:null,activatedAt:0,updatedAt:0 });
const localDate = (n: number | null) => n ? new Date(n-new Date(n).getTimezoneOffset()*60000).toISOString().slice(0,16) : '';
const dateLabel = (n: number | null) => n ? new Date(n).toLocaleString() : 'Not yet';
export default function SocialPanel({ active, onUnauthorized }: { active: boolean; onUnauthorized: () => void }) {
  const [state,setState] = useState<SocialSnapshot|null>(null);
  const [connection,setConnection] = useState<SocialConnection|null>(null);
  const [login,setLogin] = useState<Login|null>(null);
  const [media,setMedia] = useState<Media[]>([]);
  const [draft,setDraft] = useState<AutomationRule>(blank);
  const [keywords,setKeywords] = useState('');
  const [editing,setEditing] = useState(false);
  const [revision,setRevision] = useState(0);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const [testText,setTestText] = useState('');
  const [testMedia,setTestMedia] = useState('');
  const [result,setResult] = useState<{matched: boolean; rule?: string; privateText?: string; publicText?: string}|null>(null);
  const generation = useRef(0);
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get('instagram');
    if (!result) return;
    const messages: Record<string,string> = {
      connected: 'Unified Login connected to @hive.purdue. Delivery remains paused. Check comment access and test a new webhook next.',
      cancelled: 'Instagram connection cancelled. Your previous connection was kept.',
      hive_instagram_account_not_shared: 'Select the business portfolio containing @hive.purdue and share that Instagram account.',
      instagram_login_state_invalid: 'This login could not be matched to this browser. Start again from Connect with Unified Login.',
      instagram_login_expired: 'The login expired. Start again from Connect with Unified Login.',
    };
    setMessage(messages[result] || 'Instagram could not connect. Check the Meta configuration and permissions, then try again. Your previous connection was kept.');
    window.history.replaceState(null, '', window.location.pathname);
  },[]);
  useEffect(() => () => { generation.current++; },[]);
  const fail = (e: unknown) => { if(e instanceof AdminError && e.status===401) onUnauthorized(); else setError(e instanceof Error ? e.message : 'Cannot reach Social.'); };
  async function load() { const data = await adminRequest<SocialSnapshot>('/api/admin/social/state'); setState(data); return data; }
  useEffect(() => {
    if(!active) return;
    let stopped=false;
    async function poll() { try { const data=await adminRequest<SocialSnapshot>('/api/admin/social/state'); if(!stopped) setState(data); } catch(e) { if(!stopped) fail(e); } }
    void poll(); const timer=setInterval(() => void poll(),5000);
    void adminRequest<Login>('/api/admin/social/login').then(data=>{if(!stopped)setLogin(data);}).catch(e=>{if(!stopped)fail(e);});
    return () => { stopped=true; clearInterval(timer); };
  },[active,onUnauthorized]);
  async function work(fn: () => Promise<void>) { const gen=generation.current; setBusy(true);setError('');setMessage(''); try { await fn(); } catch(e) { if(gen===generation.current) fail(e); } finally { if(gen===generation.current) setBusy(false); } }
  function edit(rule: AutomationRule) { setDraft({...rule});setKeywords(rule.keywords.join(', '));setRevision(state!.revision);setEditing(true);setMessage(''); }
  const patch = (p: Partial<AutomationRule>) => setDraft(d => ({...d,...p}));
  useEffect(() => {
    const warn=(e: BeforeUnloadEvent) => { if(editing) e.preventDefault(); };
    window.addEventListener('beforeunload',warn);return () => window.removeEventListener('beforeunload',warn);
  },[editing]);
  async function save(e: FormEvent) { e.preventDefault(); await work(async () => { const saved=await adminRequest<SocialSnapshot>('/api/admin/social/rules',jsonRequest('PUT',{revision,rule:{...draft,keywords:keywords.split(',').map(k=>k.trim()).filter(Boolean)}}));setState(saved);setEditing(false);setMessage(saved.paused ? 'Rule saved. Global delivery is paused.' : 'Rule saved. Enabled rules can process new comments.'); }); }
  if(!state) return <section className="admin-section"><h2>Social</h2><p>Connecting to Instagram automations…</p>{error && <p role="alert">{error}</p>}<button className="admin-button" onClick={() => void work(async()=>{await load();})}>Retry</button></section>;
  return <div className="social-panel">
    <section className="admin-section"><div className="admin-section__heading"><div><p className="admin-eyebrow">Instagram · @hive.purdue</p><h2>Comment automations</h2></div><span className="social-badge">{state.paused ? 'Delivery paused' : 'Delivery running'}</span></div>
      <p className="admin-muted">Choose a post and a keyword. Send the commenter one private message with your link, and an optional public reply.</p>
      <div className="social-connection"><h3>Instagram connection</h3><p>{login?.connected ? 'Connected through Unified Login.' : 'Connect HIVE through Meta’s Unified Login to test the new integration.'} Select the business portfolio containing @hive.purdue and share that account. We request profile/media access, comment management and messaging for private replies.</p>
        {login?.lastAttempt && <p className={login.lastAttempt.result==='failed' ? 'admin-notice admin-error' : 'admin-notice'} role={login.lastAttempt.result==='failed' ? 'alert' : 'status'}>Last login: {login.lastAttempt.result} · {loginStages[login.lastAttempt.stage] || 'checking connection'} · {dateLabel(login.lastAttempt.at)}{login.lastAttempt.metaCode !== undefined ? ` · Meta error ${login.lastAttempt.metaCode}${login.lastAttempt.metaSubcode !== undefined ? `/${login.lastAttempt.metaSubcode}` : ''}` : ''}. {login.lastAttempt.result==='started' && login.lastAttempt.stage==='login_started' ? 'Meta has not returned to our callback yet. Finish the Meta dialog and keep this tab open.' : ''}</p>}
        <button className="admin-button" disabled={busy || editing || !login?.configured || !state.paused || connection?.sendsAllowed===true} onClick={()=>void work(async()=>{const data=await adminRequest<{url:string}>('/api/admin/social/login',jsonRequest('POST',{}));window.location.assign(data.url);})}>{login?.connected ? 'Reconnect with Unified Login' : 'Connect with Unified Login'}</button>
        {login && !login.configured && <p className="admin-muted">Server setup is needed before connecting. Configure the Meta app ID, Unified Login configuration ID and parent Meta app secret.</p>}
        {login?.redirectUrl && <p className="admin-caption">Meta redirect URL: {login.redirectUrl}</p>}
        {login?.webhookUrl && <p className="admin-caption">Unified Login webhook URL: {login.webhookUrl}</p>}
        <p className="admin-muted">Connecting keeps delivery paused. The TV feed retains its existing connection.</p>
      </div>
      <div className="social-toolbar"><button className="admin-button" disabled={busy} onClick={()=>void work(async()=>{setConnection(await adminRequest('/api/admin/social/connection'));setMessage('Connection checked. Meta app review and business verification must also be confirmed in the Meta dashboard.');})}>Check connection</button><button className="admin-button" disabled={busy || (!state.paused ? false : !connection?.sendsAllowed || !connection.verifiedAccount || !connection.webhookConfigured || connection.subscription!=='subscribed' || connection.commentAccess!=='verified')} onClick={()=>void work(async()=>{setState(await adminRequest('/api/admin/social/pause',jsonRequest('PUT',{revision:state.revision,paused:!state.paused})));})}>{state.paused ? 'Resume delivery' : 'Pause all delivery'}</button></div>
      {connection && <div className="social-connection"><dl><div><dt>Account</dt><dd>{connection.username ? `@${connection.username}` : 'Unavailable'}{connection.verifiedAccount ? ' · Verified connection' : ''}</dd></div><div><dt>Token</dt><dd>{connection.token ? 'Connected' : 'Reconnect needed'}</dd></div><div><dt>Comment access</dt><dd>{connection.commentAccess}</dd></div><div><dt>Comments webhook</dt><dd>{connection.webhookConfigured ? connection.subscription : 'Server setup needed'}</dd></div><div><dt>Live delivery</dt><dd>{connection.sendsAllowed ? 'Server enabled' : 'Disabled on server'}</dd></div><div><dt>Callback URL</dt><dd>{connection.callbackUrl || 'Configure the public HTTPS origin'}</dd></div></dl>{connection.issue && <p>{connection.issue}</p>}<p className="admin-muted">Unified Login uses profile, messaging and comment-management permissions. Meta access and publication requirements must be checked separately.</p></div>}
      <p className="admin-muted">Last webhook: {dateLabel(state.lastWebhookAt)} · Worker: {dateLabel(state.workerAt)}</p>
      <p className="admin-muted">Pausing keeps pending comments. Resuming can deliver eligible comments from the backlog.</p>
      <p className="admin-caption">One private reply per comment, within seven days. A follow-up needs a response from the recipient. This panel does not run follow-up conversations.</p>
    </section>
    <div aria-live="polite">{error && <p className="admin-notice admin-error" role="alert">{error} {error.includes('another session') && <button className="admin-text-button" onClick={()=>void work(async()=>{const data=await load();setRevision(data.revision);setMessage('Latest revision loaded. Review your draft against saved rules before saving again.');})}>Load latest revision</button>}</p>}{message && <p className="admin-notice">{message}</p>}</div>
    <section className="admin-section"><div className="admin-section__heading"><div><p className="admin-eyebrow">Post-specific rules</p><h2>Automations</h2></div><button className="admin-button admin-button--primary" disabled={busy || editing} onClick={()=>edit(blank())}>+ New automation</button></div>
      {!state.rules.length && <p className="admin-muted">No automations yet. Create a draft and try it with a sample comment.</p>}
      <div className="social-rules">{state.rules.map(rule=><article className="social-rule" key={rule.id}><div><h3>{rule.name}</h3><p>{rule.keywords.join(' · ')} → Post {rule.mediaId}</p><small>{rule.enabled ? 'Enabled' : 'Draft / paused'} · Priority {rule.priority}</small></div><button className="admin-button" disabled={editing||busy} onClick={()=>edit(rule)}>Edit</button></article>)}</div>
      {editing && <form className="social-editor" onSubmit={save}><h3>{draft.id ? 'Edit automation' : 'New automation'}</h3><div className="social-fields">
        <label>Name<input required maxLength={100} value={draft.name} onChange={e=>patch({name:e.target.value})}/></label>
        <div><button type="button" className="admin-button" disabled={busy} onClick={()=>void work(async()=>{const data=await adminRequest<{media:Media[]}>('/api/admin/social/media');setMedia(data.media);})}>Load recent Instagram posts</button><p className="admin-caption">Loads up to 50 posts. Older posts can use their Instagram media ID.</p></div>
        {media.length>0 && <><label htmlFor="social-recent-post">Recent post</label><select id="social-recent-post" value={draft.mediaId} onChange={e=>patch({mediaId:e.target.value})}><option value="">Choose a post</option>{media.map(m=><option key={m.id} value={m.id}>{m.mediaType} · {m.caption || m.id}</option>)}</select></>}
        <label>Instagram media ID<input required inputMode="numeric" pattern="[0-9]{1,40}" maxLength={40} value={draft.mediaId} onChange={e=>patch({mediaId:e.target.value})}/></label>
        <label>Keywords or phrases, separated by commas<input required maxLength={1600} placeholder="guide, send the link" value={keywords} onChange={e=>setKeywords(e.target.value)}/></label>
        <div><label htmlFor="social-private-message">Private message</label><textarea id="social-private-message" required maxLength={800} rows={4} value={draft.privateText} onChange={e=>patch({privateText:e.target.value})}/></div>
        <label>Link (optional, HTTPS)<input type="url" maxLength={500} placeholder="https://…" value={draft.link} onChange={e=>patch({link:e.target.value})}/></label>
        <div><label htmlFor="social-public-reply">Public reply (optional)</label><textarea id="social-public-reply" maxLength={500} rows={2} value={draft.publicText} onChange={e=>patch({publicText:e.target.value})}/><span className="admin-caption">Sent only after Instagram confirms the private message.</span></div>
        <label>Priority (higher wins)<input type="number" min={0} max={100} required value={draft.priority} onChange={e=>patch({priority:Number(e.target.value)})}/></label>
        <div className="social-dates"><label>Starts (local time)<input type="datetime-local" value={localDate(draft.startsAt)} onChange={e=>patch({startsAt:e.target.value ? new Date(e.target.value).getTime() : null})}/></label><label>Ends (local time)<input type="datetime-local" value={localDate(draft.endsAt)} onChange={e=>patch({endsAt:e.target.value ? new Date(e.target.value).getTime() : null})}/></label></div>
        <label className="admin-checkbox"><input type="checkbox" checked={draft.enabled} onChange={e=>patch({enabled:e.target.checked})}/> Enable for new comments after saving</label>
      </div><p className="admin-muted">One private message per person per rule. Saving changes cancels queued actions for this rule. Global pause overrides enabled rules.</p><div className="social-toolbar"><button className="admin-button admin-button--primary" disabled={busy}>Save automation</button><button type="button" className="admin-button" disabled={busy} onClick={()=>setEditing(false)}>Cancel</button></div></form>}
    </section>
    <section className="admin-section"><p className="admin-eyebrow">No messages sent</p><h2>Try a sample comment</h2><p className="admin-muted">Preview keyword matching against saved rules, including drafts. Delivery eligibility and duplicate checks still apply to real comments.</p><form className="social-fields" onSubmit={e=>{e.preventDefault();void work(async()=>{setResult(await adminRequest('/api/admin/social/simulate',jsonRequest('POST',{mediaId:testMedia,text:testText})));await load();});}}><label htmlFor="social-test-post">Post</label><select id="social-test-post" required value={testMedia} onChange={e=>setTestMedia(e.target.value)}><option value="">Choose a saved rule's post</option>{[...new Set(state.rules.map(r=>r.mediaId))].map(id=><option key={id}>{id}</option>)}</select><label>Sample comment<input required maxLength={10000} value={testText} onChange={e=>setTestText(e.target.value)}/></label><button className="admin-button" disabled={busy}>Preview match</button></form>
      {result && <div className="admin-notice"><strong>{result.matched ? `Would match: ${result.rule}` : 'No matching rule'}</strong>{result.privateText && <><p className="admin-eyebrow">Private message preview</p><p className="social-copy">{result.privateText}</p></>}{result.publicText && <p>Public reply: {result.publicText}</p>}</div>}
    </section>
    <section className="admin-section"><p className="admin-eyebrow">Recent results</p><h2>Activity</h2>{!state.activity.length && <p className="admin-muted">Sample matches and real comment processing will appear here.</p>}<ol className="social-activity">{state.activity.map(a=><li key={`${a.kind}-${a.id}`}><div><strong>{a.kind} · {a.status}</strong><time>{dateLabel(a.created_at)}</time></div><p>{a.reason || (a.status==='sent' ? 'Instagram confirmed delivery.' : a.status==='queued' ? 'Waiting for eligible delivery.' : a.status==='sending' ? 'Waiting for Instagram confirmation.' : 'No delivery was confirmed.')}</p>{a.comment_id && <small>Comment {a.comment_id}</small>}{a.text && <p className="social-copy">{a.text}</p>}</li>)}</ol></section>
  </div>;
}

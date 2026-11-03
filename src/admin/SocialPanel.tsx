import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { AutomationRule, LinkButton, SocialConnection, SocialSnapshot } from '../data/automation.ts';
import { matches, privateMessage } from '../lib/automation.ts';
import { AdminError, adminRequest, jsonRequest } from './api.ts';
import { activityView, defaultName, deliveryStatus, draftIssues, isUnmatched, mediaKind, parseKeywords, ruleStatus, when } from './social-status.ts';
import type { Tone } from './social-status.ts';

type Media = { id: string; caption: string; permalink: string; mediaType: string };
type Login = { configured: boolean; connected: boolean; redirectUrl: string | null; webhookUrl: string | null; lastAttempt?: { at: number; stage: string; result: string; httpStatus?: number; metaCode?: number; metaSubcode?: number } | null };
const loginStages: Record<string,string> = { login_started:'waiting for Meta to return to this site',callback_received:'returning from Meta',validate_state:'matching the login to this browser',delivery_gate:'checking delivery is disabled',code_exchange:'exchanging the authorization code',save_candidate:'saving the authorization for troubleshooting',business_discovery:'reading the business portfolio',account_discovery:'finding the shared HIVE account',subscribe_comments:'subscribing to comments',verify_subscription:'verifying the comment subscription',save_credential:'saving the new connection',complete:'connection saved' };
const oauthMessages: Record<string,string> = {
  connected: 'Instagram connected to @hive.purdue. Delivery stays paused until you go live.',
  cancelled: 'Instagram connection cancelled. The previous connection was kept.',
  hive_instagram_account_not_shared: 'Select the business portfolio containing @hive.purdue and share that Instagram account.',
  instagram_login_state_invalid: 'This login couldn’t be matched to this browser. Start again from Reconnect Instagram.',
  instagram_login_expired: 'The login expired. Start again from Reconnect Instagram.',
};
const blank = (): AutomationRule => ({ id:'',name:'',mediaId:'',keywords:[],privateText:'',link:'',publicText:'',enabled:false,priority:0,startsAt:null,endsAt:null,activatedAt:0,updatedAt:0 });
const localDate = (n: number | null) => n ? new Date(n-new Date(n).getTimezoneOffset()*60000).toISOString().slice(0,16) : '';
const fullDate = (n: number | null) => n ? new Date(n).toLocaleString() : 'Not yet';
const excerpt = (text: string, max = 90) => { const t = text.replace(/\s+/g,' ').trim(); return t.length > max ? t.slice(0,max-1).trimEnd()+'…' : t; };
const hostOf = (link: string) => { try { return new URL(link).hostname.replace(/^www\./,''); } catch { return link; } };

function Hex({ tone }: { tone: Tone }) {
  return <svg className={`social-hex social-hex--${tone}`} viewBox="0 0 20 22" aria-hidden="true"><path d="M10 1.5 18.5 6.25v9.5L10 20.5 1.5 15.75v-9.5Z"/></svg>;
}
function Pill({ tone, children }: { tone: Tone; children: ReactNode }) { return <span className={`social-pill social-pill--${tone}`}><Hex tone={tone}/>{children}</span>; }

export default function SocialPanel({ active, onUnauthorized }: { active: boolean; onUnauthorized: () => void }) {
  const [state,setState] = useState<SocialSnapshot|null>(null);
  const [sendsAllowed,setSendsAllowed] = useState<boolean|undefined>(undefined);
  const [connection,setConnection] = useState<SocialConnection|null>(null);
  const [login,setLogin] = useState<Login|null>(null);
  const [media,setMedia] = useState<Media[]|null>(null);
  const [mediaState,setMediaState] = useState<'idle'|'loading'|'error'>('idle');
  const [draft,setDraft] = useState<AutomationRule>(blank);
  const [buttonMode,setButtonMode] = useState(false);
  const [original,setOriginal] = useState('');
  const [keywords,setKeywords] = useState('');
  const [editing,setEditing] = useState(false);
  const [showIssues,setShowIssues] = useState(false);
  const [revision,setRevision] = useState(0);
  const [conflict,setConflict] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const [confirmLive,setConfirmLive] = useState(false);
  const [postFilter,setPostFilter] = useState('');
  const [manualPost,setManualPost] = useState(false);
  const [tryText,setTryText] = useState('');
  const [showUnmatched,setShowUnmatched] = useState(false);
  const [activityLimit,setActivityLimit] = useState(8);
  const [testText,setTestText] = useState('');
  const [testMedia,setTestMedia] = useState('');
  const [result,setResult] = useState<{matched: boolean; rule?: string; privateText?: string; button?: LinkButton; publicText?: string}|null>(null);
  const [now,setNow] = useState(Date.now());
  const generation = useRef(0);
  const editorRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const status = new URLSearchParams(window.location.search).get('instagram');
    if (!status) return;
    setMessage(oauthMessages[status] || 'Instagram couldn’t connect. Your previous connection was kept. Open Connection and troubleshooting for details.');
    window.history.replaceState(null, '', window.location.pathname);
  },[]);
  useEffect(() => () => { generation.current++; },[]);
  const fail = (e: unknown) => {
    if (e instanceof AdminError && e.status===401) return onUnauthorized();
    if (e instanceof AdminError && e.status===409 && e.message.startsWith('Social changed')) setConflict(true);
    setError(e instanceof Error ? e.message : 'Can’t reach Social. Check your connection and try again.');
  };
  const accept = (data: SocialSnapshot) => { setState(data); if (data.sendsAllowed !== undefined) setSendsAllowed(data.sendsAllowed); setNow(Date.now()); return data; };
  async function load() { return accept(await adminRequest<SocialSnapshot>('/api/admin/social/state')); }
  useEffect(() => {
    if(!active) return;
    let stopped=false;
    async function poll() { try { const data=await adminRequest<SocialSnapshot>('/api/admin/social/state'); if(!stopped) accept(data); } catch(e) { if(!stopped) fail(e); } }
    void poll(); const timer=setInterval(() => void poll(),5000);
    void adminRequest<Login>('/api/admin/social/login').then(data=>{if(!stopped)setLogin(data);}).catch(e=>{if(!stopped)fail(e);});
    return () => { stopped=true; clearInterval(timer); };
  },[active,onUnauthorized]);
  async function loadMedia() {
    setMediaState('loading');
    try { const data=await adminRequest<{media:Media[]}>('/api/admin/social/media'); setMedia(data.media); setMediaState('idle'); }
    catch(e) { if (e instanceof AdminError && e.status===401) onUnauthorized(); setMediaState('error'); }
  }
  // Post captions make rules readable; load them once when Social is first opened while connected.
  useEffect(() => { if(active && login?.connected && media===null && mediaState==='idle') void loadMedia(); },[active,login?.connected]);
  async function work(fn: () => Promise<void>) { const gen=generation.current; setBusy(true);setError('');setMessage(''); try { await fn(); } catch(e) { if(gen===generation.current) fail(e); } finally { if(gen===generation.current) setBusy(false); } }

  const fingerprint = (rule: AutomationRule, words: string) => JSON.stringify({...rule, keywords: parseKeywords(words)});
  const dirty = editing && fingerprint(draft,keywords) !== original;
  useEffect(() => {
    const warn=(e: BeforeUnloadEvent) => { if(editing) e.preventDefault(); };
    window.addEventListener('beforeunload',warn);return () => window.removeEventListener('beforeunload',warn);
  },[editing]);
  function edit(rule: AutomationRule) {
    const words = rule.keywords.join(', ');
    setDraft({...rule});setKeywords(words);setOriginal(fingerprint(rule,words));setRevision(state!.revision);setConflict(false);
    setButtonMode(!!rule.buttonLabel);
    setEditing(true);setShowIssues(false);setManualPost(false);setPostFilter('');setTryText('');setMessage('');setError('');
    requestAnimationFrame(() => editorRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }
  const patch = (p: Partial<AutomationRule>) => setDraft(d => ({...d,...p}));
  const mediaById = useMemo(() => new Map((media || []).map(m => [m.id,m])), [media]);
  const issues = draftIssues(draft, keywords);
  if (buttonMode && !draft.buttonLabel?.trim()) issues.push({field:'button',text:'Add the label people will tap.'});
  const issue = (field: string) => showIssues ? issues.find(i => i.field===field)?.text : undefined;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (issues.length) { setShowIssues(true); setError('Check the highlighted fields.'); return; }
    await work(async () => {
      const words = parseKeywords(keywords);
      const rule = { ...draft, mediaId: draft.mediaId.trim(), keywords: words, name: draft.name.trim() || defaultName(words, mediaById.get(draft.mediaId)?.caption || '') };
      const saved = accept(await adminRequest<SocialSnapshot>('/api/admin/social/rules',jsonRequest('PUT',{revision,rule})));
      setEditing(false);setConflict(false);
      setMessage(rule.enabled ? (saved.paused || saved.sendsAllowed !== true ? 'Automation saved and on. It replies once delivery is live.' : 'Automation saved and replying to new comments.') : 'Automation saved and off.');
    });
  }
  async function toggle(rule: AutomationRule) {
    await work(async () => {
      const saved = accept(await adminRequest<SocialSnapshot>('/api/admin/social/rules',jsonRequest('PUT',{revision:state!.revision,rule:{...rule,enabled:!rule.enabled}})));
      setMessage(rule.enabled ? 'Automation turned off.' : saved.paused || saved.sendsAllowed !== true ? 'Automation on. It replies once delivery is live.' : 'Automation on and replying to new comments.');
    });
  }
  async function setPaused(paused: boolean) {
    await work(async () => { accept(await adminRequest<SocialSnapshot>('/api/admin/social/pause',jsonRequest('PUT',{revision:state!.revision,paused}))); setConfirmLive(false); setMessage(paused ? 'Paused. Nothing sends until you go live again.' : 'Live. Automations that are on now reply to matching comments.'); });
  }

  if(!state) return <section className="admin-section"><h2>Social</h2><p className="admin-muted">Loading Instagram automations…</p>{error && <p className="admin-notice admin-error" role="alert">{error}</p>}<button className="admin-button" onClick={() => void work(async()=>{await load();})}>Try again</button></section>;

  const delivery = deliveryStatus({ connected: login ? login.connected : null, sendsAllowed, paused: state.paused });
  const live = delivery.tone === 'live';
  const canReconnect = !busy && !editing && !!login?.configured && state.paused && sendsAllowed === false;
  const connect = () => void work(async()=>{const data=await adminRequest<{url:string}>('/api/admin/social/login',jsonRequest('POST',{}));window.location.assign(data.url);});
  const unmatched = state.activity.filter(isUnmatched);
  const activity = state.activity.filter(a => showUnmatched || !isUnmatched(a));
  const selected = mediaById.get(draft.mediaId);
  const filteredPosts = (media || []).filter(m => !postFilter.trim() || m.caption.toLowerCase().includes(postFilter.trim().toLowerCase()));
  const draftWords = parseKeywords(keywords);
  const tryMatch = tryText.trim() ? matches(tryText, draftWords) : null;
  const dm = privateMessage(draft);
  const ended = !!draft.endsAt && draft.endsAt <= now;

  return <div className="social-panel">
    <section className={`social-status social-status--${delivery.tone}`} aria-labelledby="social-status-title">
      <div className="social-status__main">
        <p className="social-status__account">Instagram · @hive.purdue</p>
        <h2 id="social-status-title"><Hex tone={delivery.tone}/>{delivery.title}</h2>
        <p className="social-status__detail">{delivery.detail}</p>
      </div>
      <ul className="social-gates" aria-label="What controls sending">
        <li><span>Instagram</span><strong>{login ? (login.connected ? 'Connected' : 'Not connected') : 'Checking…'}</strong></li>
        <li><span>Server send switch</span><strong>{sendsAllowed === undefined ? 'Unknown' : sendsAllowed ? 'On' : 'Off'}</strong></li>
        <li><span>Delivery</span><strong>{state.paused ? 'Paused' : 'Live'}</strong></li>
      </ul>
      <div className="social-status__actions">
        {login && !login.connected && <button className="admin-button admin-button--primary" disabled={!canReconnect} onClick={connect}>Connect Instagram</button>}
        {state.paused ? (confirmLive
          ? <div className="social-confirm" role="group" aria-label="Confirm going live"><p>Go live now? Matching comments from the last seven days that arrived while paused can be answered too.</p><div><button className="admin-button admin-button--primary" disabled={busy} onClick={()=>void setPaused(false)}>Go live</button><button className="admin-button" disabled={busy} onClick={()=>setConfirmLive(false)}>Cancel</button></div></div>
          : <><button className="admin-button" disabled={busy || !delivery.canGoLive} aria-describedby={delivery.canGoLive ? undefined : 'social-live-blocker'} onClick={()=>setConfirmLive(true)}>Go live…</button>{!delivery.canGoLive && delivery.blocker && <p id="social-live-blocker" className="social-status__blocker">{delivery.blocker}</p>}</>)
          : <button className="admin-button admin-button--primary" disabled={busy} onClick={()=>void setPaused(true)}>Pause everything</button>}
      </div>
    </section>

    <div className="social-feedback" aria-live="polite">
      {error && <p className="admin-notice admin-error" role="alert">{error} {conflict && <button className="admin-text-button" onClick={()=>void work(async()=>{const data=await load();setRevision(data.revision);setConflict(false);setMessage('Loaded the latest changes. Your edits are still here; review them and save again.');})}>Load latest changes</button>}</p>}
      {message && <p className="admin-notice" role="status">{message}</p>}
    </div>

    <section className="admin-section social-rules-section" aria-labelledby="social-rules-title">
      <div className="admin-section__heading"><div><h2 id="social-rules-title">Automations</h2><p className="admin-muted">When someone comments a keyword on a post, they get a private message.</p></div>{!editing && <button className="admin-button admin-button--primary" disabled={busy} onClick={()=>edit(blank())}>New automation</button>}</div>

      {editing && <form ref={editorRef} className="social-editor" onSubmit={save} noValidate aria-labelledby="social-editor-title">
        <div className="social-editor__head"><h3 id="social-editor-title">{draft.id ? 'Edit automation' : 'New automation'}</h3>{dirty && <span className="admin-muted">Unsaved changes</span>}</div>
        {ended && <p className="admin-notice" role="status">This automation ended {when(draft.endsAt!, now)} and won’t reply until the end date is removed or moved later. <button type="button" className="admin-text-button" onClick={()=>patch({endsAt:null})}>Remove end date</button></p>}
        <div className="social-editor__grid">
          <div className="social-editor__form">
            <fieldset className="social-step" aria-describedby={issue('post') ? 'social-post-issue' : undefined}>
              <legend>Which post?</legend>
              {selected && !manualPost
                ? <div className="social-post social-post--chosen"><div><span className="social-post__kind">{mediaKind(selected.mediaType)}</span><p>{excerpt(selected.caption,140) || 'No caption'}</p></div><div className="social-post__tools">{selected.permalink && <a href={selected.permalink} target="_blank" rel="noreferrer">View on Instagram ↗</a>}<button type="button" className="admin-text-button" onClick={()=>patch({mediaId:''})}>Change post</button></div></div>
                : manualPost ? null
                : draft.mediaId ? <div className="social-post social-post--chosen"><div><span className="social-post__kind">Older post</span><p>Not in your 50 most recent posts. It is checked before anything is sent.</p></div><div className="social-post__tools"><button type="button" className="admin-text-button" onClick={()=>patch({mediaId:''})}>Change post</button></div></div>
                : mediaState==='loading' ? <p className="admin-muted">Loading your recent posts…</p>
                : mediaState==='error' || media===null ? <p className="admin-muted">Couldn’t load your posts. <button type="button" className="admin-text-button" onClick={()=>void loadMedia()}>Try again</button> or <button type="button" className="admin-text-button" onClick={()=>setManualPost(true)}>enter a post ID</button>.</p>
                : <>
                  {media.length > 6 && <label className="social-search">Search captions<input type="search" value={postFilter} onChange={e=>setPostFilter(e.target.value)} placeholder="test drive"/></label>}
                  <div className="social-posts">{filteredPosts.slice(0,12).map(m => <label key={m.id} className="social-post social-post--option"><input type="radio" name="social-post" value={m.id} checked={draft.mediaId===m.id} onChange={()=>patch({mediaId:m.id})}/><span className="social-post__kind">{mediaKind(m.mediaType)}</span><span className="social-post__caption">{excerpt(m.caption) || 'No caption'}</span></label>)}</div>
                  {!filteredPosts.length && <p className="admin-muted">No captions match “{postFilter}”.</p>}
                  <p className="admin-caption"><button type="button" className="admin-text-button" onClick={()=>void loadMedia()}>Refresh posts</button></p>
                </>}
              {manualPost && <label className="social-field">Instagram post ID<input inputMode="numeric" pattern="[0-9]{1,40}" maxLength={40} value={draft.mediaId} onChange={e=>patch({mediaId:e.target.value.trim()})}/><span className="admin-caption">For posts older than your 50 most recent. <button type="button" className="admin-text-button" onClick={()=>setManualPost(false)}>Pick from recent posts</button></span></label>}
              {issue('post') && <p id="social-post-issue" className="social-issue">{issue('post')}</p>}
            </fieldset>

            <fieldset className="social-step">
              <legend>Which word starts it?</legend>
              <label className="social-field">Keyword<input value={keywords} maxLength={1600} placeholder="drive" aria-invalid={!!issue('keywords')} aria-describedby="social-keyword-help" onChange={e=>setKeywords(e.target.value)}/></label>
              <p id="social-keyword-help" className="admin-caption">{issue('keywords') ? <span className="social-issue">{issue('keywords')}</span> : 'Capitals don’t matter. Add more with commas: drive, test drive.'}</p>
            </fieldset>

            <fieldset className="social-step">
              <legend>What should the private message say?</legend>
              <label className="social-field">Message<textarea rows={3} maxLength={draft.buttonLabel ? 640 : 800} value={draft.privateText} aria-invalid={!!issue('message')} onChange={e=>patch({privateText:e.target.value})}/></label>
              {issue('message') && <p className="social-issue">{issue('message')}</p>}
              <label className="social-field"><span>Link <span className="social-optional">optional</span></span><input type="url" inputMode="url" maxLength={500} placeholder="https://" value={draft.link} aria-invalid={!!issue('link')} onChange={e=>patch({link:e.target.value})}/></label>
              {issue('link') && <p className="social-issue">{issue('link')}</p>}
              <label className="admin-checkbox"><input type="checkbox" checked={buttonMode} onChange={e=>{setButtonMode(e.target.checked);patch({buttonLabel:e.target.checked ? 'Test Drive Signup' : ''});}}/> Show link as a button (test)</label>
              {buttonMode && <><label className="social-field">Button label<input required maxLength={20} value={draft.buttonLabel || ''} aria-invalid={!!issue('button')} onChange={e=>patch({buttonLabel:e.target.value})}/></label>{issue('button') && <p className="social-issue">{issue('button')}</p>}<p className="admin-caption">Test on a fresh comment first. Button delivery is not yet verified for this Instagram connection. Rejection won’t send a second message automatically.</p></>}
            </fieldset>

            <fieldset className="social-step">
              <legend>Reply publicly too? <span className="social-optional">optional</span></legend>
              <label className="social-field">Public comment reply<textarea rows={2} maxLength={500} placeholder="Sent, check your DMs!" value={draft.publicText} onChange={e=>patch({publicText:e.target.value})}/></label>
              <p className="admin-caption">Posted under their comment only after Instagram confirms the private message.</p>
            </fieldset>

            <details className="social-more">
              <summary>More options</summary>
              <div className="social-more__body">
                <label className="social-field">Name<input maxLength={100} value={draft.name} placeholder={defaultName(draftWords, selected?.caption || '')} onChange={e=>patch({name:e.target.value})}/><span className="admin-caption">Shown only here. Left blank, it’s named after the keyword and post.</span></label>
                <div className="social-dates"><label className="social-field">Start replying<input type="datetime-local" value={localDate(draft.startsAt)} onChange={e=>patch({startsAt:e.target.value ? new Date(e.target.value).getTime() : null})}/></label><label className="social-field">Stop replying<input type="datetime-local" value={localDate(draft.endsAt)} onChange={e=>patch({endsAt:e.target.value ? new Date(e.target.value).getTime() : null})}/></label></div>
                <label className="social-field">Priority<input type="number" min={0} max={100} value={draft.priority} onChange={e=>patch({priority:Math.max(0,Math.min(100,Math.round(Number(e.target.value)||0)))})}/><span className="admin-caption">When two automations on one post share a keyword, the higher number answers.</span></label>
                {!manualPost && <button type="button" className="admin-text-button" onClick={()=>setManualPost(true)}>Enter a post ID instead</button>}
              </div>
            </details>
          </div>

          <aside className="social-preview" aria-label="Preview">
            <p className="social-preview__label">What they’ll get</p>
            <div className="social-dm">
              {dm ? <div className="social-bubble">{draft.privateText.trim() && <span>{draft.privateText.trim()}</span>}{draft.link.trim() && (draft.buttonLabel ? <span className="social-dm-button">{draft.buttonLabel}</span> : <span className="social-bubble__link">{draft.link.trim()}</span>)}</div> : <p className="social-bubble social-bubble--empty">Your message appears here.</p>}
              {draft.link.trim() && <p className="admin-caption">{draft.buttonLabel ? `Button opens ${hostOf(draft.link)}. Layout is illustrative until tested in Instagram.` : 'Instagram makes this text link tappable.'}</p>}
            </div>
            {draft.publicText.trim() && <><p className="social-preview__label">Under their comment</p><p className="social-public"><strong>hive.purdue</strong> {draft.publicText.trim()}</p></>}
            <label className="social-field social-try">Try a comment<input value={tryText} maxLength={500} placeholder={`Can I get the ${draftWords[0] || 'link'}?`} onChange={e=>setTryText(e.target.value)}/></label>
            {tryMatch !== null && <p className={`social-try__result social-try__result--${tryMatch ? 'yes' : 'no'}`} role="status">{tryMatch ? 'Matches. This person would get the message above.' : `No match. The keyword has to appear as its own word${draftWords[0] ? `: “${draftWords[0]}” matches “${draftWords[0]} please”, not “${draftWords[0]}r”` : ''}.`}</p>}
            <p className="admin-caption">Testing here sends nothing.</p>
          </aside>
        </div>

        <div className="social-editor__foot">
          <label className="social-switch"><input type="checkbox" role="switch" checked={draft.enabled} onChange={e=>patch({enabled:e.target.checked})}/><span>{draft.enabled ? 'On' : 'Off'}</span><small>{draft.enabled ? (live ? 'Replies to new comments after you save.' : 'Replies to new comments once delivery is live.') : 'Saved without replying.'}</small></label>
          <div className="social-editor__buttons"><button type="button" className="admin-button" disabled={busy} onClick={()=>{setEditing(false);setConflict(false);setError('');}}>{dirty ? 'Discard changes' : 'Cancel'}</button><button className="admin-button admin-button--primary" disabled={busy}>{busy ? 'Saving…' : 'Save automation'}</button></div>
        </div>
      </form>}

      {!state.rules.length && !editing && <div className="social-empty"><p>No automations yet.</p><p className="admin-muted">Pick a post, choose a keyword like “guide”, and write the message people get when they comment it.</p></div>}
      <ul className="social-rules">{state.rules.map(rule => {
        const status = ruleStatus(rule, now, live), post = mediaById.get(rule.mediaId);
        return <li key={rule.id} className={`social-rule social-rule--${status.tone}`}>
          <div className="social-rule__top"><Pill tone={status.tone}>{status.label}</Pill><div className="social-rule__actions"><button className="admin-button admin-button--small" disabled={busy || editing} onClick={()=>void toggle(rule)}>{rule.enabled ? 'Turn off' : 'Turn on'}</button><button className="admin-button admin-button--small" disabled={busy || editing} onClick={()=>edit(rule)}>Edit</button></div></div>
          <p className="social-rule__keyword">{rule.keywords.map(k => `“${k}”`).join(' ')}</p>
          <p className="social-rule__post">{post ? <>on {mediaKind(post.mediaType).toLowerCase()} {post.permalink ? <a href={post.permalink} target="_blank" rel="noreferrer">{excerpt(post.caption,70) || 'without caption'}</a> : excerpt(post.caption,70)}</> : rule.name}</p>
          <dl className="social-rule__copy"><div><dt>Message</dt><dd>{excerpt(rule.privateText,120)}{rule.link && <span className="social-rule__link">{rule.buttonLabel ? ` + button “${rule.buttonLabel}”` : ` + link to ${hostOf(rule.link)}`}</span>}</dd></div>{rule.publicText && <div><dt>Public</dt><dd>{excerpt(rule.publicText,80)}</dd></div>}</dl>
          <p className="admin-caption">{status.detail}</p>
        </li>;
      })}</ul>
    </section>

    <section className="admin-section" aria-labelledby="social-activity-title">
      <div className="admin-section__heading"><div><h2 id="social-activity-title">Activity</h2><p className="admin-muted">Replies and test comments, newest first.</p></div></div>
      {!activity.length && <p className="admin-muted">{unmatched.length ? 'Only comments without a keyword so far.' : 'Nothing yet. Replies show up here as comments come in.'}</p>}
      <ol className="social-activity">{activity.slice(0,activityLimit).map(a => { const v = activityView(a, state.rules); return <li key={`${a.kind}-${a.id}`}>
        <Pill tone={v.tone}>{v.label}</Pill>
        <div className="social-activity__body"><p><strong>{v.kind}</strong>{v.rule && <> for {v.rule}</>}</p><p className="admin-muted">{v.detail}</p>{a.text && <p className="social-copy">{a.text}</p>}{a.comment_id && <small>Comment {a.comment_id}</small>}</div>
        <time dateTime={new Date(a.created_at).toISOString()}>{when(a.created_at, now)}</time>
      </li>; })}</ol>
      <div className="social-activity__more">
        {activity.length > activityLimit && <button className="admin-text-button" onClick={()=>setActivityLimit(n=>n+20)}>Show more</button>}
        {unmatched.length > 0 && <button className="admin-text-button" onClick={()=>setShowUnmatched(s=>!s)}>{showUnmatched ? 'Hide' : 'Show'} {unmatched.length} comment{unmatched.length===1 ? '' : 's'} without a keyword</button>}
      </div>
    </section>

    <details className="admin-section social-advanced">
      <summary><h2>Connection and troubleshooting</h2></summary>
      <div className="social-advanced__body">
        <div className="social-advanced__group">
          <h3>Instagram connection</h3>
          <p className="admin-muted">{login?.connected ? 'Connected through Meta’s Unified Login. The TV feed keeps its own separate connection.' : 'Connect through Meta’s Unified Login: choose the business portfolio containing @hive.purdue and share that account.'}</p>
          <div className="social-toolbar">
            <button className="admin-button" disabled={busy} onClick={()=>void work(async()=>{setConnection(await adminRequest('/api/admin/social/connection'));setMessage('Connection checked. Meta app review and business verification are confirmed in the Meta dashboard, not here.');})}>Check connection</button>
            <button className="admin-button" disabled={!canReconnect} onClick={connect}>{login?.connected ? 'Reconnect Instagram' : 'Connect Instagram'}</button>
          </div>
          {!canReconnect && login?.configured && !editing && <p className="admin-caption">Connecting needs delivery paused and the server send switch off.</p>}
          {editing && <p className="admin-caption">Save or discard the automation you’re editing before connecting.</p>}
          {login && !login.configured && <p className="admin-caption">Server setup is needed first: the Meta app ID, Unified Login configuration ID and parent Meta app secret.</p>}
          {login?.lastAttempt && <p className={login.lastAttempt.result==='failed' ? 'admin-notice admin-error' : 'admin-notice'}>Last connection attempt: {login.lastAttempt.result}, {loginStages[login.lastAttempt.stage] || 'checking connection'}, {fullDate(login.lastAttempt.at)}{login.lastAttempt.metaCode !== undefined ? `. Meta error ${login.lastAttempt.metaCode}${login.lastAttempt.metaSubcode !== undefined ? `/${login.lastAttempt.metaSubcode}` : ''}` : ''}.{login.lastAttempt.result==='started' && login.lastAttempt.stage==='login_started' ? ' Meta hasn’t returned yet; finish the Meta dialog and keep this tab open.' : ''}</p>}
          {connection && <dl className="social-diagnostics">
            <div><dt>Account</dt><dd>{connection.username ? `@${connection.username}` : 'Unavailable'}{connection.verifiedAccount ? ', verified' : ''}</dd></div>
            <div><dt>Access token</dt><dd>{connection.token ? 'Working' : 'Reconnect needed'}</dd></div>
            <div><dt>Comment access</dt><dd>{connection.commentAccess === 'verified' ? 'Verified' : 'Not verified'}</dd></div>
            <div><dt>Comment notifications</dt><dd>{connection.webhookConfigured ? ({ subscribed:'Subscribed', missing:'Not subscribed', unknown:'Unknown' })[connection.subscription] : 'Server setup needed'}</dd></div>
            <div><dt>Server send switch</dt><dd>{connection.sendsAllowed ? 'On' : 'Off'}</dd></div>
            <div><dt>Notification URL</dt><dd>{connection.callbackUrl || 'Set the public HTTPS origin'}</dd></div>
            {connection.issue && <div className="social-diagnostics__issue"><dt>Issue</dt><dd>{connection.issue}</dd></div>}
          </dl>}
          {(login?.redirectUrl || login?.webhookUrl) && <dl className="social-diagnostics">{login.redirectUrl && <div><dt>Meta redirect URL</dt><dd>{login.redirectUrl}</dd></div>}{login.webhookUrl && <div><dt>Unified Login webhook URL</dt><dd>{login.webhookUrl}</dd></div>}</dl>}
          <p className="admin-caption">Last comment notification: {fullDate(state.lastWebhookAt)}. Delivery worker last ran: {fullDate(state.workerAt)}.</p>
        </div>
        <div className="social-advanced__group">
          <h3>Check saved automations</h3>
          <p className="admin-muted">See which saved automation would answer a comment, including ones that are off. Nothing is sent; the test appears in Activity.</p>
          <form className="social-test" onSubmit={e=>{e.preventDefault();void work(async()=>{setResult(await adminRequest('/api/admin/social/simulate',jsonRequest('POST',{mediaId:testMedia,text:testText})));await load();});}}>
            <label className="social-field">Post<select required value={testMedia} onChange={e=>setTestMedia(e.target.value)}><option value="">Choose a post</option>{[...new Set(state.rules.map(r=>r.mediaId))].map(id=><option key={id} value={id}>{mediaById.get(id) ? excerpt(mediaById.get(id)!.caption,60) || 'Post without caption' : `Post ${id}`}</option>)}</select></label>
            <label className="social-field">Comment<input required maxLength={10000} value={testText} onChange={e=>setTestText(e.target.value)}/></label>
            <button className="admin-button" disabled={busy || !testMedia}>Check</button>
          </form>
          {result && <div className="admin-notice"><strong>{result.matched ? `Answered by ${result.rule}` : 'No saved automation matches'}</strong>{result.privateText && <p className="social-copy">{result.privateText}</p>}{result.button && <p>Button: {result.button.title} → {result.button.url}</p>}{result.publicText && <p>Public reply: {result.publicText}</p>}</div>}
        </div>
        <div className="social-advanced__group">
          <h3>How delivery works</h3>
          <ul className="social-facts">
            <li>Instagram allows one private reply per comment, within seven days of it. Each person gets one message per automation.</li>
            <li>Only comments made after an automation is turned on get a reply.</li>
            <li>Pausing keeps comments waiting; going live can answer that backlog. A message already being sent may still finish.</li>
            <li>Saving an automation cancels anything it had queued, so old wording is never sent.</li>
            <li>“Check Instagram” means delivery couldn’t be confirmed. It is never retried automatically; look in the inbox using the comment ID.</li>
            <li>Follow-up conversations and Live comments aren’t handled here. URL buttons are an optional test.</li>
          </ul>
        </div>
      </div>
    </details>
  </div>;
}

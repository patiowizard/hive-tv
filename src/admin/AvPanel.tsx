import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { rotationVariants, SLIDE_VARIANTS } from '../data/settings.ts';
import type { PlayerResponse, PlayerSettings, SlideConfig } from '../data/settings.ts';
import { playerPositionAt } from '../lib/player-schedule.ts';
import { AdminError, adminRequest, jsonRequest, loadAdmin, saveSlides } from './api.ts';
import './admin.css';

const VARIANT_LABELS = { instagram: 'Instagram', linkedin: 'LinkedIn', announcements: '#announcements', socialEvents: '#social-events' } as const;
const SLACK_LABELS = { announcements: '#announcements', socialEvents: '#social-events' } as const;

const DEFAULT_LOGO = '/hive-video-wall-4k.png';
const copy = (slides: SlideConfig[]) => slides.map(slide => ({ ...slide }));
const fingerprint = (slides: SlideConfig[]) => JSON.stringify(slides);
const timeLabel = (seconds: number) => seconds >= 60 ? `${Math.floor(seconds / 60)}m${seconds % 60 ? ` ${seconds % 60}s` : ''}` : `${seconds}s`;

export function AdminLogin({ onLogin }: { onLogin: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try { await adminRequest('/api/admin/session', jsonRequest('POST', { accessKey: code })); setCode(''); onLogin(); }
    catch (error) { setError(error instanceof Error ? error.message : 'Cannot reach the server.'); }
    finally { setBusy(false); }
  }
  return <div className="admin-shell admin-login"><form className="admin-login__form" onSubmit={submit}>
    <p className="admin-eyebrow">Purdue HIVE · Administration</p>
    <h1>HIVE admin</h1>
    <p className="admin-muted">Sign in to manage the TVs and Instagram automations.</p>
    <label htmlFor="admin-code">Admin access code</label>
    <input id="admin-code" type="password" autoComplete="current-password" required value={code} onChange={event => setCode(event.target.value)} disabled={busy} />
    <button className="admin-button admin-button--primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    <p className="admin-error" role="alert">{error}</p>
    <a href="/display" target="_blank" rel="noreferrer">Open the public display ↗</a>
  </form></div>;
}

export default function AvPanel({ active, onUnauthorized }: { active: boolean; onUnauthorized: () => void }) {
  const [auth, setAuth] = useState<'loading' | 'locked' | 'ready'>('loading');
  const [live, setLive] = useState<PlayerResponse | null>(null);
  const [draft, setDraft] = useState<SlideConfig[]>([]);
  const [baseRevision, setBaseRevision] = useState(0);
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [offline, setOffline] = useState(false);
  const [tick, setTick] = useState(Date.now());
  const dirty = !!live && fingerprint(draft) !== fingerprint(live.settings.slides);
  const dirtyRef = useRef(dirty); dirtyRef.current = dirty;
  const authRef = useRef(auth); authRef.current = auth;
  const lastSaved = useRef('');
  const serverOffset = useRef(0);
  const mounted = useRef(true);
  const acceptedRevision = useRef(-1);
  const sessionGeneration = useRef(0);

  const accept = useCallback((response: PlayerResponse, replace = false) => {
    if (!mounted.current) return;
    if (response.settings.revision < acceptedRevision.current) return;
    acceptedRevision.current = response.settings.revision;
    serverOffset.current = response.serverTime - Date.now();
    const nextFingerprint = fingerprint(response.settings.slides);
    if (replace || !dirtyRef.current) {
      setDraft(copy(response.settings.slides)); setBaseRevision(response.settings.revision); setConflict(false);
    } else if (nextFingerprint === lastSaved.current) {
      // A remote command changes the revision but leaves the draft's schedule base intact.
      setBaseRevision(response.settings.revision);
    } else { setConflict(true); }
    lastSaved.current = nextFingerprint;
    setLive(response); setAuth('ready'); setOffline(false);
  }, []);

  const refresh = useCallback(async (replace = false) => {
    const generation = sessionGeneration.current;
    try { const response = await loadAdmin(); if (generation === sessionGeneration.current) accept(response, replace); }
    catch (error) {
      if (!mounted.current || generation !== sessionGeneration.current) return;
      if (error instanceof AdminError && error.status === 401) { sessionGeneration.current++; acceptedRevision.current = -1; setAuth('locked'); setLive(null); setDraft([]); }
      else { setOffline(true); setError(error instanceof Error ? error.message : 'Cannot reach the server.'); }
    }
  }, [accept]);

  useEffect(() => {
    mounted.current = true; document.body.classList.add('is-admin');
    let cancelled = false; let timer: ReturnType<typeof setTimeout>;
    const poll = async () => { if (authRef.current !== 'locked') await refresh(); if (!cancelled) timer = setTimeout(poll, 2000); };
    void poll();
    const clock = setInterval(() => setTick(Date.now()), 250);
    return () => { mounted.current = false; cancelled = true; clearTimeout(timer); clearInterval(clock); document.body.classList.remove('is-admin'); };
  }, [refresh]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function perform(name: string, work: () => Promise<void>) {
    setBusy(name); setError(''); setMessage('');
    try { await work(); }
    catch (error) {
      if (error instanceof AdminError && error.status === 401) { sessionGeneration.current++; acceptedRevision.current = -1; setAuth('locked'); setLive(null); setDraft([]); }
      else { setError(error instanceof Error ? error.message : 'Cannot reach the server.'); if (error instanceof AdminError && error.status === 409) setConflict(true); }
    } finally { setBusy(''); }
  }

  function edit(id: string, patch: Partial<SlideConfig>) { setDraft(previous => previous.map(slide => slide.id === id ? { ...slide, ...patch } : slide)); setMessage(''); }
  function move(index: number, direction: number) { setDraft(previous => { const next = copy(previous); const target = index + direction; if (target >= 0 && target < next.length) [next[index], next[target]] = [next[target]!, next[index]!]; return next; }); }

  async function upload(file: File, id?: string) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setError('Choose a PNG, JPEG or WebP image.'); return; }
    if (file.size > 15 * 1024 * 1024) { setError('Choose an image under 15 MB.'); return; }
    if (!id && draft.length >= 20) { setError('The schedule can contain up to 20 slides. Remove an image slide first.'); return; }
    await perform('upload', async () => {
      const image = await createImageBitmap(file);
      const wide = Math.abs(image.width / image.height - 16 / 9) < 0.02;
      image.close();
      const { url } = await adminRequest<{ url: string }>('/api/admin/uploads', { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
      if (id) edit(id, { imageUrl: url });
      else setDraft(previous => [...previous, { id: `image-${crypto.randomUUID()}`, kind: 'image', title: file.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Event image', durationSeconds: 120, enabled: true, imageUrl: url }]);
      setMessage(`Image uploaded. Save the schedule to show it on the TVs.${wide ? '' : ' This image will be fitted with black space to keep it whole.'}`);
    });
  }
  const chooseFile = (id?: string) => (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file, id); };
  const control = (action: 'show' | 'resume', slideId?: string, platform?: NonNullable<PlayerSettings['playback']['platform']>) => void perform('control', async () => {
    const response = await adminRequest<PlayerResponse>('/api/admin/control', jsonRequest('POST', { action, slideId, platform }));
    accept(response); setMessage(action === 'resume' ? 'Automatic rotation resumed.' : 'Slide selected. The TVs update within a few seconds.');
  });
  async function save(event: FormEvent) {
    event.preventDefault();
    if (draft.some(slide => !Number.isInteger(slide.durationSeconds) || slide.durationSeconds < 3 || slide.durationSeconds > 3600)) { setError('Every slide needs a whole-number duration between 3 and 3,600 seconds.'); return; }
    if (!draft.some(slide => slide.enabled)) { setError('Keep at least one slide enabled.'); return; }
    await perform('save', async () => { accept(await saveSlides(baseRevision, draft), true); setMessage('Schedule saved. The TVs are running the updated rotation.'); });
  }

  useEffect(() => { if (auth === 'locked') onUnauthorized(); }, [auth, onUnauthorized]);
  if (auth === 'locked') return null;
  if (auth === 'loading' || !live) return <div className="admin-loading"><p className="admin-eyebrow">Purdue HIVE · Administration</p><h1>Connecting…</h1>{error && <><p role="alert">{error}</p><button className="admin-button" onClick={() => void refresh(true)}>Try again</button></>}</div>;
  const settings: PlayerSettings = live.settings;
  const position = playerPositionAt(settings, tick + serverOffset.current);
  if (!position) return <div className="admin-loading"><h1>Schedule unavailable</h1><p>Reload the saved schedule to reconnect.</p><button className="admin-button" onClick={() => void refresh(true)}>Reload schedule</button></div>;
  const enabled = settings.slides.filter(slide => slide.enabled);
  const total = draft.filter(slide => slide.enabled).reduce((sum, slide) => sum + slide.durationSeconds, 0);

  return <div className="admin-av">


    <section className="admin-onair" aria-labelledby="onair-title">
      <div className="admin-monitor">{active && <iframe src="/display" title="Live TV display preview" tabIndex={-1} />}</div>
      <div className="admin-onair__info"><p className="admin-eyebrow">{offline ? 'Connection interrupted' : 'TV playback'}</p><h2 id="onair-title">{position.slide.title}</h2><p className="admin-onair__mode">{settings.playback.mode === 'hold' ? 'Holding until you resume' : 'Automatic rotation'}{position.slide.kind === 'social' ? ` · ${position.platform === 'instagram' ? 'Instagram' : 'LinkedIn'}` : position.slide.kind === 'slack' ? ` · ${SLACK_LABELS[position.channel]}` : ''}</p>
        <div className="admin-progress" role="progressbar" aria-label="Slide progress" aria-valuenow={settings.playback.mode === 'hold' ? 0 : Math.floor(position.slotElapsedMs / position.durationMs * 100)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: settings.playback.mode === 'hold' ? '0%' : `${Math.min(100, position.slotElapsedMs / position.durationMs * 100)}%` }} /></div>
        <p className="admin-muted">{settings.playback.mode === 'hold' ? 'Choose another slide below or return to the schedule.' : `${Math.max(0, Math.ceil((position.durationMs - position.slotElapsedMs) / 1000))} seconds until the next slide`}</p>
        <button className="admin-button admin-button--primary" disabled={!!busy || offline} onClick={() => control('resume')}>Resume rotation</button>
        <p className="admin-caption">This follows the shared playback clock. It does not confirm that the TV laptop is online.</p>
      </div>
    </section>

    <section className="admin-section" aria-labelledby="manual-title"><div className="admin-section__heading"><div><p className="admin-eyebrow">Choose what is on</p><h2 id="manual-title">Switch the TVs</h2></div><p className="admin-muted">Your choice stays up until you resume rotation.</p></div>
      <div className="admin-choices">{enabled.flatMap(slide => slide.kind === 'social' ? (['instagram', 'linkedin'] as const).map(platform => <button key={platform} className="admin-choice" aria-pressed={settings.playback.mode === 'hold' && settings.playback.slideId === slide.id && settings.playback.platform === platform} disabled={!!busy || offline} onClick={() => control('show', slide.id, platform)}><span>{platform === 'instagram' ? 'Instagram' : 'LinkedIn'}</span><small>Show & hold ↗</small></button>)
        : slide.kind === 'slack' ? (['announcements', 'socialEvents'] as const).map(channel => <button key={channel} className="admin-choice" aria-pressed={settings.playback.mode === 'hold' && settings.playback.slideId === slide.id && settings.playback.platform === channel} disabled={!!busy || offline} onClick={() => control('show', slide.id, channel)}><span>{SLACK_LABELS[channel]}</span><small>Show & hold ↗</small></button>) : <button key={slide.id} className="admin-choice" aria-pressed={settings.playback.mode === 'hold' && settings.playback.slideId === slide.id} disabled={!!busy || offline} onClick={() => control('show', slide.id)}>{(slide.kind === 'logo' || slide.kind === 'image') && <img src={slide.imageUrl || DEFAULT_LOGO} alt="" />}<span>{slide.title}</span><small>Show & hold ↗</small></button>)}</div>
    </section>

    <div className="admin-notices" aria-live="polite">{error && <p className="admin-notice admin-error" role="alert">{error}</p>}{message && <p className="admin-notice">{message}</p>}{offline && <p className="admin-notice">The server is unreachable. Changes are paused; this panel will reconnect automatically.</p>}{conflict && <p className="admin-notice">Another admin changed the schedule. Your edits are preserved here. <button className="admin-text-button" onClick={() => { if (window.confirm('Discard your unsaved edits and reload the saved schedule?')) void refresh(true); }}>Reload saved schedule</button></p>}</div>

    <form className="admin-section" onSubmit={save}><div className="admin-section__heading"><div><p className="admin-eyebrow">Set the rotation</p><h2>Slides & timing</h2></div><label className={`admin-button admin-button--primary ${busy ? 'admin-disabled' : ''}`}>+ Add event image<input className="admin-file" aria-label="Add event image" type="file" accept="image/png,image/jpeg,image/webp" disabled={!!busy || offline || draft.length >= 20} onChange={chooseFile()} /></label></div>
      <p className="admin-muted admin-section__intro">Use a 16:9 PNG, JPEG or WebP image, up to 15 MB. Images stay whole. Changes go live when you save.</p>
      <fieldset className="admin-editor" disabled={busy === 'save'}><legend className="admin-file">Edit slides and their timing</legend><ol className="admin-slides">{draft.map((slide, index) => <li className={`admin-slide ${!slide.enabled ? 'admin-slide--off' : ''}`} key={slide.id}>
        <div className="admin-slide__thumbnail">{slide.kind === 'logo' || slide.kind === 'image' ? <img src={slide.imageUrl || DEFAULT_LOGO} alt={`${slide.title} artwork`} /> : <span>{({ social: 'Social', slack: 'Slack', clock: 'Clock', calendar: 'Calendar' } as Record<string, string>)[slide.kind] ?? slide.title}</span>}</div>
        <div className="admin-slide__details"><label className="admin-label" htmlFor={`title-${slide.id}`}>Slide {index + 1}</label><input id={`title-${slide.id}`} value={slide.title} maxLength={80} required onChange={event => edit(slide.id, { title: event.target.value })} />
          {(slide.kind === 'logo' || slide.kind === 'image') && <div className="admin-image-actions"><label className="admin-text-button">{busy === 'upload' ? 'Uploading…' : 'Replace image'}<input className="admin-file" type="file" accept="image/png,image/jpeg,image/webp" aria-label={`Replace ${slide.title} image`} disabled={!!busy || offline} onChange={chooseFile(slide.id)} /></label>{slide.kind === 'logo' && slide.imageUrl && <button className="admin-text-button" type="button" onClick={() => edit(slide.id, { imageUrl: undefined })}>Restore original artwork</button>}</div>}
          {(slide.kind === 'social' || slide.kind === 'slack') && <fieldset className="admin-variants"><legend>Include in automatic rotation</legend>{SLIDE_VARIANTS[slide.kind].map(variant => <label className="admin-checkbox" key={variant}><input type="checkbox" checked={rotationVariants(slide).includes(variant)} disabled={rotationVariants(slide).length === 1 && rotationVariants(slide).includes(variant)} onChange={event => edit(slide.id, { variants: SLIDE_VARIANTS[slide.kind as 'social' | 'slack'].filter(item => item === variant ? event.target.checked : rotationVariants(slide).includes(item)) })} />{VARIANT_LABELS[variant]}</label>)}<p className="admin-muted">Keep at least one source selected, or turn off this slide.</p></fieldset>}
        </div>
        <div className="admin-slide__duration"><label className="admin-label" htmlFor={`duration-${slide.id}`}>Seconds on screen</label><input id={`duration-${slide.id}`} type="number" min={3} max={3600} step={1} required value={slide.durationSeconds || ''} onChange={event => edit(slide.id, { durationSeconds: Number(event.target.value) })} /></div>
        <div className="admin-slide__tools"><label className="admin-checkbox"><input type="checkbox" checked={slide.enabled} onChange={event => edit(slide.id, { enabled: event.target.checked })} /> In rotation</label><div className="admin-reorder"><button type="button" className="admin-button admin-button--small" aria-label={`Move ${slide.title} up`} disabled={index === 0} onClick={() => move(index, -1)}>↑</button><button type="button" className="admin-button admin-button--small" aria-label={`Move ${slide.title} down`} disabled={index === draft.length - 1} onClick={() => move(index, 1)}>↓</button>{slide.kind === 'image' && <button type="button" className="admin-text-button" onClick={() => setDraft(previous => previous.filter(item => item.id !== slide.id))}>Remove</button>}</div></div>
      </li>)}</ol></fieldset>
      <div className="admin-save"><div><strong>{draft.filter(slide => slide.enabled).length} slides · {timeLabel(total)} per loop</strong><p className="admin-muted">{dirty ? 'You have unsaved changes.' : 'The saved schedule is up to date.'} Each loop shows the next checked source for Social and Slack.</p></div><div className="admin-save__buttons"><button type="button" className="admin-button" disabled={!dirty || !!busy} onClick={() => { if (window.confirm('Discard your unsaved edits?')) { setDraft(copy(settings.slides)); setBaseRevision(settings.revision); setConflict(false); setMessage(''); } }}>Discard edits</button><button className="admin-button admin-button--primary" disabled={!dirty || !!busy || offline || conflict}>{busy === 'save' ? 'Saving…' : 'Save schedule'}</button></div></div>
    </form>
    <footer className="admin-footer"><p>The TV laptop opens <a href="/display">/display</a> and sends it to the TVs over HDMI. This panel controls that shared display remotely.</p><p>Display content is public. Admin changes require sign-in.</p></footer>
  </div>;
}

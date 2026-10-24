import { useCallback, useEffect, useState } from 'react';
import AvPanel, { AdminLogin } from './AvPanel.tsx';
import SocialPanel from './SocialPanel.tsx';
import { AdminError, adminRequest } from './api.ts';
import './admin.css';

export default function AdminApp() {
  const [auth, setAuth] = useState<'loading'|'locked'|'ready'>('loading');
  const [section, setSection] = useState(location.pathname === '/admin/social' ? 'social' : 'av');
  const [error, setError] = useState('');
  const locked = useCallback(() => setAuth('locked'), []);
  const check = useCallback(async () => {
    try { await adminRequest('/api/admin/session'); setAuth('ready'); setError(''); }
    catch(e) { if (e instanceof AdminError && e.status===401) setAuth('locked'); else setError(e instanceof Error ? e.message : 'Cannot connect.'); }
  }, []);
  useEffect(() => { void check(); document.body.classList.add('is-admin'); const pop = () => setSection(location.pathname === '/admin/social' ? 'social' : 'av'); window.addEventListener('popstate',pop); return () => { document.body.classList.remove('is-admin'); window.removeEventListener('popstate',pop); }; },[check]);
  function navigate(next: string) { history.pushState({},'',`/admin/${next}`); setSection(next); }
  if (auth==='locked') return <AdminLogin onLogin={() => void check()} />;
  if (auth==='loading') return <main className="admin-shell admin-loading"><h1>Connecting…</h1>{error && <><p role="alert">{error}</p><button className="admin-button" onClick={() => void check()}>Try again</button></>}</main>;
  return <main className="admin-shell"><div className="admin-container">
    <header className="admin-header"><div><p className="admin-eyebrow">Purdue HIVE</p><h1>HIVE admin</h1></div><nav aria-label="Admin links"><a className="admin-button" href="/display" target="_blank" rel="noreferrer">Open display ↗</a><button className="admin-button" onClick={() => void adminRequest('/api/admin/session',{method:'DELETE'}).then(locked).catch(e => setError(e.message))}>Sign out</button></nav></header>
    <nav className="admin-tabs" aria-label="Admin sections">{['av','social'].map(item => <button key={item} className={`admin-button ${section===item ? 'admin-button--primary' : ''}`} aria-current={section===item ? 'page' : undefined} onClick={() => navigate(item)}>{item==='av' ? 'AV' : 'Social'}</button>)}</nav>
    {error && <p className="admin-notice" role="alert">{error}</p>}
    <div hidden={section!=='av'}><AvPanel active={section==='av'} onUnauthorized={locked} /></div>
    <div hidden={section!=='social'}><SocialPanel active={section==='social'} onUnauthorized={locked} /></div>
  </div></main>;
}

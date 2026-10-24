import { lazy, Suspense } from 'react';
import DisplayApp from './display/DisplayApp.tsx';

const AdminApp = lazy(() => import('./admin/AdminApp.tsx'));
const PreviewApp = lazy(() => import('./display/PreviewApp.tsx'));

export default function App() {
  const admin = /^\/admin(?:\/|$)/.test(window.location.pathname);
  const preview = new URLSearchParams(window.location.search).get('preview') === '1';
  return <Suspense fallback={<main className="unlock" aria-label="Loading HIVE TV" />}>
    {admin ? <AdminApp /> : preview ? <PreviewApp /> : <DisplayApp />}
  </Suspense>;
}

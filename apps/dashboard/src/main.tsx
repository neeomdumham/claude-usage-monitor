import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App.tsx';
import { Join } from './Join.tsx';
import { call, PluginRepositoryContext } from './lib.ts';

const root = createRoot(document.getElementById('root')!);

async function load() {
  root.render(<p role="status" className="px-8 py-16 text-muted">Loading…</p>);
  try {
    const res = await call<{ repositoryUrl: string }>('/api/plugin-config');
    if (res.status !== 200 || !res.data?.repositoryUrl) throw new Error('Plugin configuration unavailable');
    root.render(
      <PluginRepositoryContext.Provider value={res.data.repositoryUrl}>
        <Join />
      </PluginRepositoryContext.Provider>,
    );
  } catch {
    root.render(
      <div className="space-y-3 px-8 py-16 text-muted">
        <p role="alert">Could not load the plugin configuration.</p>
        <button type="button" className="rounded-md border border-rule px-3 py-1.5 text-sm" onClick={load}>Try again</button>
      </div>,
    );
  }
}

if (window.location.pathname === '/join') void load();
else root.render(<App />);

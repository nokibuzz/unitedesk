import { useEffect, useState } from 'react';
import { useTheme } from './useTheme';
import { getDefaultSection, saveDefaultSection, type MainSection } from './personal';
import SprintPage from '../features/sprint/SprintPage';
import ReviewQueuePage from '../features/reviews/ReviewQueuePage';
import DocumentsPage from '../features/documents/DocumentsPage';
import SettingsPage from '../features/settings/SettingsPage';
import UsefulLinksLauncher from '../features/useful-links/UsefulLinksLauncher';
import ToolsPage from '../features/tools/ToolsPage';
import PokerPage from '../features/poker/PokerPage';
import RetroPage from '../features/retro/RetroPage';
import WorkspacePage, { WorkContextPage } from '../features/workspace/WorkspacePage';
import AuthGate, { type SignedInUser } from './AuthGate';

type Section = MainSection | 'settings' | 'poker' | 'retro' | 'work';
function sectionFromHash(fallback: MainSection): Section {
  if (window.location.hash === '#/workspace') return 'workspace';
  if (window.location.hash.startsWith('#/work/')) return 'work';
  if (window.location.hash === '#/sprint') return 'sprint';
  if (window.location.hash === '#/reviews') return 'reviews';
  if (window.location.hash.startsWith('#/documents')) return 'documents';
  if (window.location.hash.startsWith('#/tools/poker')) return 'poker';
  if (window.location.hash.startsWith('#/tools/retro')) return 'retro';
  if (window.location.hash === '#/tools') return 'tools';
  if (window.location.hash === '#/settings' || window.location.hash === '#/settings/team' || window.location.hash === '#/settings/retro') return 'settings';
  return fallback;
}
function SettingsIcon() {
  return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M10 2.8h4l.7 2.1c.5.2 1 .4 1.5.7l2-.9 2.8 2.8-.9 2c.3.5.5 1 .7 1.5l2.1.7v4l-2.1.7c-.2.5-.4 1-.7 1.5l.9 2-2.8 2.8-2-.9c-.5.3-1 .5-1.5.7L14 23h-4l-.7-2.1c-.5-.2-1-.4-1.5-.7l-2 .9L3 18.3l.9-2c-.3-.5-.5-1-.7-1.5L1 14.1v-4l2.2-.7c.2-.5.4-1 .7-1.5l-.9-2 2.8-2.8 2 .9c.5-.3 1-.5 1.5-.7L10 2.8Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" transform="translate(1 0) scale(.92)"/><circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.5"/></svg>;
}
function DashboardApp({ user, onLogout }: { user: SignedInUser | null; onLogout?: () => Promise<void> }) {
  const demo = import.meta.env.MODE === 'demo';
  const { mode, setMode } = useTheme();
  const [defaultSection, setDefaultSectionState] = useState<MainSection>(getDefaultSection);
  const [section, setSection] = useState<Section>(() => sectionFromHash(getDefaultSection()));
  useEffect(() => {
    const onHashChange = () => setSection(sectionFromHash(getDefaultSection()));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  function setDefaultSection(next: MainSection) { saveDefaultSection(next); setDefaultSectionState(next); }
  return <div className="app-shell">
    <header className="site-header"><div className="header-content">
      <a className="brand" href={`#/${defaultSection}`} aria-label="UniteDesk home"><img className="brand-mark" src={`${import.meta.env.BASE_URL}favicon.svg?v=2`} alt="" /><span>UniteDesk</span></a>
      <nav className="site-nav" aria-label="Main navigation"><a href="#/workspace" aria-current={section === 'workspace' ? 'page' : undefined}>Workspace</a><a href="#/sprint" aria-current={section === 'sprint' || section === 'work' ? 'page' : undefined}>Sprint</a><a href="#/reviews" aria-current={section === 'reviews' ? 'page' : undefined}>Review Queue</a><a href="#/documents" aria-current={section === 'documents' ? 'page' : undefined}>Knowledge</a><a href="#/tools" aria-current={section === 'tools' || section === 'poker' || section === 'retro' ? 'page' : undefined}>Tools</a></nav>
      <UsefulLinksLauncher />
      <a className="settings-link" href="#/settings" aria-label="Settings" aria-current={section === 'settings' ? 'page' : undefined} title="Settings"><SettingsIcon /></a>
      {user ? <div className="account-menu"><span title={user.email}>{user.name}</span><button type="button" onClick={() => void onLogout?.()}>Sign out</button></div> : null}
    </div></header>
    {demo ? <div className="demo-banner" role="status"><strong>Public demo</strong><span>Sample data · team tools run in this browser · no accounts connected</span><a href="https://github.com/nokibuzz/unitedesk" target="_blank" rel="noopener noreferrer">View source ↗</a></div> : null}
    <main className={`main-content ${section === 'documents' ? 'documents-main' : section === 'poker' || section === 'retro' ? 'poker-main' : 'sprint-main'}`}>
      {section === 'workspace' ? <WorkspacePage userId={user?.id ?? 'demo'} userName={user?.name} /> : section === 'work' ? <WorkContextPage ticketKey={decodeURIComponent(window.location.hash.slice('#/work/'.length))} userId={user?.id ?? 'demo'} /> : section === 'sprint' ? <SprintPage /> : section === 'reviews' ? <ReviewQueuePage userName={user?.name} /> : section === 'documents' ? <DocumentsPage /> : section === 'tools' ? <ToolsPage /> : section === 'poker' ? <PokerPage canPublish={demo || user?.role === 'admin'} /> : section === 'retro' ? <RetroPage /> : <SettingsPage mode={mode} onModeChange={setMode} defaultSection={defaultSection} onDefaultSectionChange={setDefaultSection} canManage={demo || user?.role === 'admin'} account={user} />}
    </main>
    <footer className="site-footer"><span>UniteDesk</span><span>Built for teams, together.</span></footer>
  </div>;
}

export default function App() {
  return import.meta.env.MODE === 'demo' ? <DashboardApp user={null} /> : <AuthGate>{(user, logout) => <DashboardApp user={user} onLogout={logout} />}</AuthGate>;
}

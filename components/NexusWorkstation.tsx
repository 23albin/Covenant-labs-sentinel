'use client';

import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  ChevronLeft,
  ChevronRight,
  Clock,
  Command,
  Database,
  Download,
  FileCheck,
  FileText,
  FolderKanban,
  Globe2,
  LayoutDashboard,
  Network,
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { apiDownloadExecutable, apiFetch } from '@/lib/api-client';
import type { NavSection, OperatorRole, PersonnelRecord } from '@/types/sentinel';
import AuditLogsView from './views/AuditLogsView';
import CasesView from './views/CasesView';
import EntitiesView from './views/EntitiesView';
import EvidenceView from './views/EvidenceView';
import GeospatialView from './views/GeospatialView';
import JarvisView from './views/JarvisView';
import OverviewView from './views/OverviewView';
import PersonnelView from './views/PersonnelView';
import RelationshipsView from './views/RelationshipsView';
import ReportsView from './views/ReportsView';
import SettingsView from './views/SettingsView';
import TimelineView from './views/TimelineView';

const SOLO_ROLE: OperatorRole = 'Administrator';

const NAV_ITEMS: {
  id: NavSection;
  code: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'overview', code: '01', label: 'Overview', icon: LayoutDashboard },
  { id: 'jarvis', code: '02', label: 'JARVIS AI', icon: Bot },
  { id: 'cases', code: '03', label: 'Case Management', icon: FolderKanban },
  { id: 'personnel', code: '04', label: 'Personnel Search', icon: Users },
  { id: 'entities', code: '05', label: 'Entity Intelligence', icon: Database },
  { id: 'relationships', code: '06', label: 'Relationship Analysis', icon: Network },
  { id: 'geospatial', code: '07', label: 'Geospatial Matrix', icon: Globe2 },
  { id: 'evidence', code: '08', label: 'Digital Evidence', icon: FileCheck },
  { id: 'timeline', code: '09', label: 'Timeline Analysis', icon: Clock },
  { id: 'reports', code: '10', label: 'Intelligence Reports', icon: FileText },
  { id: 'audit', code: '11', label: 'Activity Logs', icon: Activity },
  { id: 'settings', code: '12', label: 'System Settings', icon: Settings },
];

export default function NexusWorkstation() {
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [collapsed, setCollapsed] = useState(false);
  const [downloadingExe, setDownloadingExe] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [personnelInitialQuery, setPersonnelInitialQuery] = useState('');

  // Command palette (Ctrl+K) for hacker-style rapid module jump & people search
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [palettePeople, setPalettePeople] = useState<PersonnelRecord[]>([]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!paletteOpen) return;
    let active = true;
    const timer = setTimeout(() => {
      apiFetch<{ personnel: PersonnelRecord[] }>(
        `/api/personnel?q=${encodeURIComponent(paletteQuery)}`
      )
        .then((res) => {
          if (active) setPalettePeople(res.personnel.slice(0, 6));
        })
        .catch(() => {
          if (active) setPalettePeople([]);
        });
    }, 100);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [paletteOpen, paletteQuery]);

  const activeNav = NAV_ITEMS.find((n) => n.id === activeSection) || NAV_ITEMS[0];

  async function handleDownloadExe() {
    setDownloadingExe(true);
    setDownloadError('');
    try {
      await apiDownloadExecutable('/api/downloads/windows-exe', 'covenant_cyber_x64.exe');
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingExe(false);
    }
  }

  function jumpToPerson(queryText: string) {
    setPersonnelInitialQuery(queryText);
    setActiveSection('personnel');
    setPaletteOpen(false);
  }

  const filteredNav = NAV_ITEMS.filter(
    (item) =>
      !paletteQuery.trim() ||
      item.label.toLowerCase().includes(paletteQuery.toLowerCase()) ||
      item.code.includes(paletteQuery)
  );

  return (
    <div className="nexus-grid-bg flex min-h-screen text-slate-200">
      {/* Compact Collapsible Terminal Sidebar */}
      <aside
        className={`sticky top-0 flex h-screen flex-col border-r border-cyan-500/25 bg-[#060B12] transition-all duration-150 shrink-0 ${
          collapsed ? 'w-[56px]' : 'w-[218px]'
        }`}
      >
        <div className="flex h-11 items-center justify-between border-b border-cyan-500/25 px-2.5">
          {!collapsed && (
            <span className="font-display text-xs font-bold tracking-wider text-cyan-300 whitespace-nowrap">
              Covenant-Cyber
            </span>
          )}
          <button
            type="button"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-[2px] border border-cyan-500/25 p-1 text-slate-400 hover:border-cyan-400/50 hover:text-cyan-300"
          >
            {collapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronLeft className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        <nav aria-label="Workstation modules" className="flex-1 space-y-0.5 overflow-y-auto p-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                title={item.label}
                onClick={() => setActiveSection(item.id)}
                className={`flex w-full items-center gap-2 rounded-[2px] px-2 py-1.5 text-left text-[11px] font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                    : 'text-slate-400 border border-transparent hover:bg-[#0D1724] hover:text-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {!collapsed && (
                  <>
                    <span className="font-mono text-[10px] text-slate-500">{item.code}</span>
                    <span className="truncate">{item.label}</span>
                  </>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-cyan-500/20 p-2 pb-12">
          {collapsed ? (
            <div
              title="Solo Workstation · In-Memory Mode"
              className="flex items-center justify-center py-1"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
            </div>
          ) : (
            <div className="space-y-0.5 rounded-[2px] border border-cyan-500/20 bg-[#080E16] px-2 py-1.5 font-mono text-[10px]">
              <div className="flex items-center gap-1.5 text-slate-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span className="truncate">Solo Workstation</span>
              </div>
              <div className="truncate text-cyan-400">In-Memory · No DB</div>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Strict 3-Zone Single-Line Top Bar matching Covenant-Cyber Header */}
        <header className="flex h-11 items-center justify-between gap-6 border-b border-cyan-500/25 bg-[#060B12] px-4">
          <div className="flex items-center gap-2 text-xs whitespace-nowrap shrink-0">
            <span className="font-display font-bold tracking-wide text-slate-100">
              Covenant-Cyber
            </span>
            <span className="font-mono text-slate-600">/</span>
            <span className="font-mono text-cyan-300">{activeNav.label}</span>
          </div>

          <nav
            aria-label="Quick module links"
            className="hidden lg:flex items-center gap-4 text-xs font-medium text-slate-400"
          >
            <button
              type="button"
              onClick={() => setActiveSection('overview')}
              className={`hover:text-cyan-300 whitespace-nowrap shrink-0 ${
                activeSection === 'overview' ? 'text-cyan-300 underline underline-offset-4' : ''
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('jarvis')}
              className={`inline-flex items-center gap-1 hover:text-cyan-300 whitespace-nowrap shrink-0 ${
                activeSection === 'jarvis' ? 'text-cyan-300 underline underline-offset-4' : 'text-teal-300'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              <span>JARVIS</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('relationships')}
              className={`hover:text-cyan-300 whitespace-nowrap shrink-0 ${
                activeSection === 'relationships'
                  ? 'text-cyan-300 underline underline-offset-4'
                  : ''
              }`}
            >
              Relationships
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('evidence')}
              className={`hover:text-cyan-300 whitespace-nowrap shrink-0 ${
                activeSection === 'evidence' ? 'text-cyan-300 underline underline-offset-4' : ''
              }`}
            >
              Evidence Lab
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('timeline')}
              className={`hover:text-cyan-300 whitespace-nowrap shrink-0 ${
                activeSection === 'timeline' ? 'text-cyan-300 underline underline-offset-4' : ''
              }`}
            >
              Timeline
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('geospatial')}
              className={`hover:text-cyan-300 whitespace-nowrap shrink-0 ${
                activeSection === 'geospatial' ? 'text-cyan-300 underline underline-offset-4' : ''
              }`}
            >
              Geospatial
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('reports')}
              className={`hover:text-cyan-300 whitespace-nowrap shrink-0 ${
                activeSection === 'reports' ? 'text-cyan-300 underline underline-offset-4' : ''
              }`}
            >
              Reports
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('personnel')}
              className={`hover:text-cyan-300 whitespace-nowrap shrink-0 ${
                activeSection === 'personnel' ? 'text-cyan-300 underline underline-offset-4' : ''
              }`}
            >
              People
            </button>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-400 hover:text-cyan-300 whitespace-nowrap shrink-0"
            >
              <Command className="h-3 w-3" />
              <span>Ctrl+K</span>
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              disabled={downloadingExe}
              onClick={handleDownloadExe}
              className="inline-flex items-center gap-1.5 rounded-[2px] border border-emerald-400/50 bg-emerald-600/20 px-3 py-1 font-mono text-[11px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/30 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3 w-3 shrink-0" />
              <span>{downloadingExe ? 'Verifying .exe...' : 'Download .exe (Win)'}</span>
            </button>
          </div>
        </header>

        {downloadError && (
          <div role="alert" className="border-b border-rose-500/40 bg-rose-950/40 px-4 py-1.5 font-mono text-[11px] text-rose-300">
            {downloadError}
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-3">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeSection}
              initial={{ opacity: 0, y: 2 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
            >
              {activeSection === 'overview' && (
                <OverviewView
                  onNavigate={(sec) => setActiveSection(sec)}
                  onInspectPerson={(q) => jumpToPerson(q)}
                />
              )}
              {activeSection === 'jarvis' && (
                <JarvisView onNavigate={(sec) => setActiveSection(sec)} />
              )}
              {activeSection === 'cases' && (
                <CasesView
                  operatorRole={SOLO_ROLE}
                  onNavigate={(sec) => setActiveSection(sec)}
                />
              )}
              {activeSection === 'personnel' && (
                <PersonnelView
                  key={personnelInitialQuery || 'default'}
                  operatorRole={SOLO_ROLE}
                  initialQuery={personnelInitialQuery}
                />
              )}
              {activeSection === 'entities' && (
                <EntitiesView
                  operatorRole={SOLO_ROLE}
                  onNavigate={(sec) => setActiveSection(sec)}
                />
              )}
              {activeSection === 'relationships' && (
                <RelationshipsView operatorRole={SOLO_ROLE} />
              )}
              {activeSection === 'geospatial' && <GeospatialView operatorRole={SOLO_ROLE} />}
              {activeSection === 'evidence' && <EvidenceView operatorRole={SOLO_ROLE} />}
              {activeSection === 'timeline' && <TimelineView operatorRole={SOLO_ROLE} />}
              {activeSection === 'reports' && <ReportsView operatorRole={SOLO_ROLE} />}
              {activeSection === 'audit' && <AuditLogsView operatorRole={SOLO_ROLE} />}
              {activeSection === 'settings' && <SettingsView operatorRole={SOLO_ROLE} />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Ctrl+K Tactical Command Palette */}
      {paletteOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 pt-20 px-4">
          <div
            role="dialog"
            aria-label="Command palette"
            className="w-full max-w-xl rounded-[2px] border border-cyan-400/45 bg-[#080E16] shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-cyan-500/25 px-3 py-2">
              <Search className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
              <input
                type="text"
                autoFocus
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                placeholder="Search modules, personnel Name, or Assigned ID..."
                className="w-full bg-transparent font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
              <button
                type="button"
                aria-label="Close command palette"
                onClick={() => setPaletteOpen(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-cyan-500/15">
              <div className="p-2">
                <div className="px-2 pb-1 font-mono text-[10px] text-slate-500">
                  Matching Personnel (Name / Assigned ID)
                </div>
                {palettePeople.length === 0 ? (
                  <div className="px-2 py-1.5 font-mono text-[11px] text-slate-500">
                    No matching personnel records.
                  </div>
                ) : (
                  palettePeople.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => jumpToPerson(person.assigned_id)}
                      className="flex w-full items-center justify-between gap-2 rounded-[2px] px-2 py-1.5 text-left hover:bg-cyan-500/10"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-7 w-7 shrink-0 overflow-hidden rounded-[2px] border border-cyan-500/35 bg-[#04070B] flex items-center justify-center font-mono text-[10px] text-cyan-300">
                          {person.image_url ? (
                            <img
                              src={person.image_url}
                              alt={person.full_name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            person.avatar_initials
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-slate-100">
                            {person.full_name}
                          </div>
                          <div className="truncate font-mono text-[10px] text-slate-400">
                            {person.occupation} · {person.organisation}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-cyan-300 shrink-0">
                        {person.assigned_id}
                      </span>
                    </button>
                  ))
                )}
              </div>
              <div className="p-2">
                <div className="px-2 pb-1 font-mono text-[10px] text-slate-500">
                  Workstation Modules
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {filteredNav.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveSection(item.id);
                          setPaletteOpen(false);
                        }}
                        className="flex items-center gap-2 rounded-[2px] px-2 py-1.5 text-left text-xs text-slate-300 hover:bg-cyan-500/10 hover:text-cyan-300"
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

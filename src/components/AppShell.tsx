import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart2,
  Bell,
  BookOpen,
  ChevronDown,
  ClipboardList,
  FileSpreadsheet,
  Flag,
  Home,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Sun,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useMentorship } from '../context/MentorshipContext';
import { formatAccountTypeLabel, formatPlainCurrency } from '../lib/forexCalculations';
import { sanitizeSafeImageSrc } from '../lib/firestore-helpers';

export type StudentTab =
  | 'dashboard'
  | 'journal'
  | 'analytics'
  | 'risk'
  | 'psychology'
  | 'analysis'
  | 'learning'
  | 'challenges'
  | 'community'
  | 'notifications'
  | 'reports'
  | 'settings';

export type AdminTab =
  | 'overview'
  | 'activity'
  | 'students'
  | 'reviews'
  | 'risk_psych'
  | 'challenges'
  | 'learning_cms'
  | 'reports'
  | 'announcements'
  | 'audit_settings';

interface AppShellProps {
  studentTab: StudentTab;
  setStudentTab: (tab: StudentTab) => void;
  adminTab: AdminTab;
  setAdminTab: (tab: AdminTab) => void;
  onOpenNewTrade?: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  studentTab,
  setStudentTab,
  adminTab,
  setAdminTab,
  onOpenNewTrade,
  children,
}) => {
  const {
    firebaseUser,
    userAccount,
    studentProfile,
    isVerifiedAdmin,
    workspaceMode,
    setWorkspaceMode,
    theme,
    toggleTheme,
    tradingAccounts,
    activeAccountId,
    setActiveAccountId,
    trades,
    learningMaterials,
    announcements,
    challengeCycles,
    myChallenges,
    unreadNotificationsCount,
    adminProfiles,
    logout,
  } = useMentorship();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeCycle = useMemo(
    () => challengeCycles.find((c) => c.status === 'active') || challengeCycles[0],
    [challengeCycles]
  );

  const cycleProgress = useMemo(() => {
    if (!activeCycle) return { day: 0, total: 30, percent: 0, title: 'Trading Challenge' };
    const start = new Date(activeCycle.startDate).getTime();
    const now = Date.now();
    const total = activeCycle.durationDays || 30;
    const elapsedDays = Math.max(1, Math.min(total, Math.floor((now - start) / 86400000) + 1));
    const percent = Math.round((elapsedDays / total) * 100);
    return { day: elapsedDays, total, percent, title: `${total}-Day Challenge` };
  }, [activeCycle]);

  const handleAdminToggle = () => {
    if (!isVerifiedAdmin) return;
    if (workspaceMode === 'admin') {
      setWorkspaceMode('student');
    } else {
      setWorkspaceMode('admin');
      setAdminTab('overview');
    }
  };

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const results: Array<{ label: string; sub: string; action: () => void }> = [];

    if (!q) {
      if (workspaceMode === 'admin' && isVerifiedAdmin) {
        return [
          {
            label: 'Mentor Overview',
            sub: 'Workspace · Admin',
            action: () => setAdminTab('overview'),
          },
          {
            label: 'Students & Profiles',
            sub: 'Roster · Admin',
            action: () => setAdminTab('students'),
          },
          {
            label: 'Journal & Chart Reviews',
            sub: 'Feedback · Admin',
            action: () => setAdminTab('reviews'),
          },
        ];
      }
      return [
        {
          label: 'Trading Journal',
          sub: 'Jump · Executions',
          action: () => setStudentTab('journal'),
        },
        {
          label: 'Position Size & Pip Calculator',
          sub: 'Jump · Risk Tool',
          action: () => setStudentTab('risk'),
        },
        {
          label: 'Performance Analytics',
          sub: 'Jump · Metrics',
          action: () => setStudentTab('analytics'),
        },
        {
          label: 'Learning Centre',
          sub: 'Jump · Lessons',
          action: () => setStudentTab('learning'),
        },
        {
          label: '30-Day Challenges',
          sub: 'Jump · Cycles',
          action: () => setStudentTab('challenges'),
        },
      ];
    }

    trades
      .filter(
        (t) =>
          t.instrument.toLowerCase().includes(q) ||
          t.strategy.toLowerCase().includes(q) ||
          t.status.toLowerCase().includes(q)
      )
      .slice(0, 4)
      .forEach((t) => {
        results.push({
          label: `${t.instrument} ${t.direction}`,
          sub: `Journal · ${t.strategy} · ${t.status}`,
          action: () => {
            setWorkspaceMode('student');
            setStudentTab('journal');
            setSearchQuery('');
          },
        });
      });

    learningMaterials
      .filter((m) => m.title.toLowerCase().includes(q) || m.category.toLowerCase().includes(q))
      .slice(0, 3)
      .forEach((m) => {
        results.push({
          label: m.title,
          sub: `Learning · ${m.category}`,
          action: () => {
            setWorkspaceMode('student');
            setStudentTab('learning');
            setSearchQuery('');
          },
        });
      });

    announcements
      .filter((a) => a.title.toLowerCase().includes(q))
      .slice(0, 2)
      .forEach((a) => {
        results.push({
          label: a.title,
          sub: `Community · ${a.category}`,
          action: () => {
            setWorkspaceMode('student');
            setStudentTab('community');
            setSearchQuery('');
          },
        });
      });

    if (workspaceMode === 'admin' && isVerifiedAdmin) {
      adminProfiles
        .filter((p) => p.fullName.toLowerCase().includes(q))
        .slice(0, 3)
        .forEach((p) => {
          results.push({
            label: p.fullName,
            sub: `Student · ${p.experienceLevel}`,
            action: () => {
              setAdminTab('students');
              setSearchQuery('');
            },
          });
        });
    }

    return results;
  }, [
    searchQuery,
    trades,
    learningMaterials,
    announcements,
    workspaceMode,
    isVerifiedAdmin,
    adminProfiles,
    setAdminTab,
    setStudentTab,
    setWorkspaceMode,
  ]);

  const studentNav: Array<{
    id: StudentTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: Home },
    { id: 'journal', label: 'Trading Journal', icon: ClipboardList },
    { id: 'analytics', label: 'Analytics', icon: BarChart2 },
    { id: 'risk', label: 'Risk Management', icon: Shield },
    { id: 'analysis', label: 'Trade Analysis', icon: Wrench },
    { id: 'learning', label: 'Learning Centre', icon: BookOpen },
    { id: 'challenges', label: 'Challenges', icon: Flag },
    { id: 'community', label: 'Community', icon: Users },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadNotificationsCount,
    },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const adminNav: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Mentor Overview', icon: Home },
    { id: 'activity', label: 'All User Activities', icon: Activity },
    { id: 'students', label: 'Students & Profiles', icon: Users },
    { id: 'reviews', label: 'Journal & Chart Reviews', icon: Wrench },
    { id: 'risk_psych', label: 'Risk & Psychology', icon: ShieldAlert },
    { id: 'challenges', label: 'Challenge Manager', icon: Flag },
    { id: 'learning_cms', label: 'Learning Centre CMS', icon: BookOpen },
    { id: 'reports', label: 'Weekly & Monthly Reports', icon: FileSpreadsheet },
    { id: 'announcements', label: 'Announcements', icon: Bell },
    { id: 'audit_settings', label: 'Audit Logs & Settings', icon: Settings },
  ];

  const displayName = studentProfile?.fullName || userAccount?.displayName || firebaseUser?.displayName || 'Trader';
  const initials = displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const enrolledInActive = activeCycle
    ? myChallenges.some((c) => c.cycleId === activeCycle.id)
    : false;

  const sidebarContent = (
    <div className="h-full flex flex-col justify-between bg-white dark:bg-[#0E1013] border-r border-zinc-200 dark:border-zinc-800/90 select-none">
      <div className="p-4 space-y-5 overflow-y-auto">
        {/* Brand Header */}
        <div className="flex items-center justify-between px-2 pt-1">
          <button
            type="button"
            onClick={() => {
              if (workspaceMode === 'admin') setAdminTab('overview');
              else setStudentTab('dashboard');
              setMobileOpen(false);
            }}
            className="text-left"
          >
            <div className="text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-100 leading-tight whitespace-nowrap">
              Forex Mentorship
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
              {workspaceMode === 'admin' ? 'Mentor Console' : 'Learn · Trade · Grow'}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mobile Active Account Switcher */}
        {(workspaceMode === 'student' || !isVerifiedAdmin) && tradingAccounts.length > 0 && (
          <div className="md:hidden px-1 space-y-1">
            <label
              htmlFor="mobile-active-account"
              className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
            >
              Active Trading Account
            </label>
            <select
              id="mobile-active-account"
              aria-label="Active trading account on mobile"
              value={activeAccountId}
              onChange={(e) => setActiveAccountId(e.target.value)}
              className="w-full h-9 px-2.5 text-xs font-medium rounded-lg bg-zinc-100/80 dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 dark:focus:border-blue-500"
            >
              <option value="all">All Accounts ({tradingAccounts.length})</option>
              {tradingAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} · {formatAccountTypeLabel(acc.accountType, acc.customTypeLabel)} ({formatPlainCurrency(acc.currentBalance, acc.currency)})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Navigation Links */}
        <nav className="space-y-0.5">
          {workspaceMode === 'student' || !isVerifiedAdmin
            ? studentNav.map((item) => {
                const Icon = item.icon;
                const active = studentTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setStudentTab(item.id);
                      setMobileOpen(false);
                    }}
                    className={`relative w-full h-9 flex items-center justify-between px-3 rounded-lg text-[13px] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30 ${
                      active
                        ? 'bg-zinc-100 text-zinc-950 font-semibold dark:bg-white/[0.07] dark:text-zinc-100'
                        : 'font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/60 dark:hover:bg-white/[0.04] hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-blue-600 dark:bg-blue-500"
                      />
                    )}
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-blue-600 dark:text-blue-400' : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="ml-2 px-1.5 py-0.5 text-[11px] font-mono font-semibold tabular-nums rounded bg-red-600 text-white leading-none shrink-0">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })
            : adminNav.map((item) => {
                const Icon = item.icon;
                const active = adminTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setAdminTab(item.id);
                      setMobileOpen(false);
                    }}
                    className={`relative w-full h-9 flex items-center gap-3 px-3 rounded-lg text-[13px] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30 ${
                      active
                        ? 'bg-zinc-100 text-zinc-950 font-semibold dark:bg-white/[0.07] dark:text-zinc-100'
                        : 'font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/60 dark:hover:bg-white/[0.04] hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-blue-600 dark:bg-blue-500"
                      />
                    )}
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-blue-600 dark:text-blue-400' : 'text-zinc-400 dark:text-zinc-500'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
        </nav>
      </div>

      {/* Bottom Pinned Challenge Card (Student) or Return to Student View (Verified Admin only) */}
      <div className="p-4 border-t border-zinc-200/80 dark:border-zinc-800/90">
        {workspaceMode === 'student' || !isVerifiedAdmin ? (
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 space-y-2.5">
            <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {activeCycle ? activeCycle.title : cycleProgress.title}
            </div>
            {activeCycle ? (
              <>
                <div className="text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                  <span className="text-blue-600 dark:text-blue-400 font-semibold">Day {cycleProgress.day}</span> of{' '}
                  {cycleProgress.total}
                  {!enrolledInActive && (
                    <span className="text-zinc-500 dark:text-zinc-400"> · Not enrolled</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 dark:bg-blue-500 rounded-full transition-all"
                      style={{ width: `${cycleProgress.percent}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {cycleProgress.percent}%
                  </span>
                </div>
              </>
            ) : (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                No active challenge cycle scheduled yet.
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                setStudentTab('challenges');
                setMobileOpen(false);
              }}
              className="w-full h-8 px-3 rounded-lg bg-white dark:bg-[#1B1F27] border border-zinc-200 dark:border-zinc-700/70 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              View Details →
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setWorkspaceMode('student')}
            className="w-full h-9 px-3 rounded-lg bg-zinc-100 dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
          >
            ← Return to Student View
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#0A0B0D] text-zinc-900 dark:text-zinc-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-12 md:h-16 bg-white/95 dark:bg-[#0E1013]/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800/90 px-3 sm:px-6 md:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 flex-1 max-w-md min-w-0 relative">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden h-8 w-8 md:h-9 md:w-9 inline-flex items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 md:w-4 md:h-4 text-zinc-400 absolute left-2.5 md:left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setSearchQuery('');
                    setSearchOpen(false);
                    searchInputRef.current?.blur();
                  }
                }}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search trades, lessons... (Ctrl+K)"
                className="w-full h-8 md:h-9 pl-8 md:pl-9 pr-8 text-xs md:text-sm rounded-lg bg-zinc-100/80 dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-[#13161B] focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchOpen(false);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              {searchOpen && searchResults.length > 0 && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setSearchOpen(false)}
                  />
                  <div className="fixed inset-x-3 top-13 sm:inset-x-auto sm:top-full sm:left-0 sm:right-0 sm:mt-1.5 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-xl py-1.5 z-50 divide-y divide-zinc-100 dark:divide-zinc-800/80">
                    {searchResults.map((res, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          res.action();
                          setSearchOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.04] flex items-center justify-between gap-3"
                      >
                        <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {res.label}
                        </span>
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0 whitespace-nowrap">
                          {res.sub}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Quick Log Trade Button (Desktop / Tablet) */}
            {workspaceMode === 'student' && onOpenNewTrade && (
              <button
                type="button"
                onClick={onOpenNewTrade}
                className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log Trade</span>
              </button>
            )}

            {/* Active Account Selector (Student mode) */}
            {workspaceMode === 'student' && tradingAccounts.length > 0 && (
              <div className="hidden md:flex items-center">
                <select
                  aria-label="Active trading account"
                  value={activeAccountId}
                  onChange={(e) => setActiveAccountId(e.target.value)}
                  className="h-9 max-w-[165px] lg:max-w-[230px] truncate px-3 text-xs font-medium rounded-lg bg-zinc-100/80 dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 dark:focus:border-blue-500"
                >
                  <option value="all">All Accounts ({tradingAccounts.length})</option>
                  {tradingAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} · {formatAccountTypeLabel(acc.accountType, acc.customTypeLabel)} ({formatPlainCurrency(acc.currentBalance, acc.currency)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Theme Switch */}
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-zinc-500 dark:text-zinc-400 bg-zinc-100/80 dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-200/70 dark:hover:bg-[#1B1F27] hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Admin Workspace Switcher — strictly visible to verified Administrators only */}
            {isVerifiedAdmin && (
              <button
                type="button"
                onClick={handleAdminToggle}
                title={
                  workspaceMode === 'admin'
                    ? 'Switch to Student View'
                    : 'Open Mentor & Admin Console'
                }
                className={`h-9 inline-flex items-center px-2.5 sm:px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30 ${
                  workspaceMode === 'admin'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                    : 'bg-zinc-100/80 dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-[#1B1F27]'
                }`}
              >
                <span className="sm:hidden">Admin</span>
                <span className="hidden sm:inline">
                  {workspaceMode === 'admin' ? 'Admin Console' : 'Admin Dashboard'}
                </span>
              </button>
            )}

            <div className="h-5 w-px bg-zinc-200 dark:bg-zinc-800 shrink-0" />

            {/* Profile Dropdown */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                className="h-9 flex items-center gap-2.5 px-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/[0.05] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30"
              >
                {(() => {
                  const safeAvatarSrc = sanitizeSafeImageSrc(firebaseUser?.photoURL || userAccount?.photoUrl);
                  return safeAvatarSrc ? (
                    <img
                      src={safeAvatarSrc}
                      alt={displayName}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 flex items-center justify-center text-[11px] font-semibold shrink-0">
                      {initials}
                    </div>
                  );
                })()}
                <div className="hidden sm:block text-left">
                  <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 leading-tight max-w-[130px] truncate">
                    {displayName}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-tight">
                    {isVerifiedAdmin ? 'Mentor / Admin' : 'Student'}
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              </button>

              {profileMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setProfileMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-xl py-1.5 z-50">
                    <div className="px-3.5 py-2 border-b border-zinc-200 dark:border-zinc-800">
                      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {displayName}
                      </p>
                      <p className="text-[11px] text-zinc-500 truncate">{firebaseUser?.email}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setWorkspaceMode('student');
                        setStudentTab('reports');
                        setProfileMenuOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.04] whitespace-nowrap"
                    >
                      Performance Reports
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setWorkspaceMode('student');
                        setStudentTab('psychology');
                        setProfileMenuOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.04] whitespace-nowrap"
                    >
                      Psychology Assessments
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setWorkspaceMode('student');
                        setStudentTab('settings');
                        setProfileMenuOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.04] whitespace-nowrap"
                    >
                      Profile & Accounts
                    </button>
                    <div className="my-1 border-t border-zinc-200 dark:border-zinc-800" />
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        logout();
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 flex items-center gap-2 whitespace-nowrap"
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0" />
                      Sign Out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-3.5 py-4 pb-16 sm:px-6 md:px-8 md:py-8 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>

        {/* Compact Mobile Quick-Nav Bar (<=15% sticky viewport cap with h-12 top + h-12 bottom = 96px) */}
        {(workspaceMode === 'student' || !isVerifiedAdmin) && (
          <nav
            aria-label="Mobile quick navigation"
            className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-12 bg-white/95 dark:bg-[#0E1013]/95 backdrop-blur-md border-t border-zinc-200 dark:border-zinc-800/90 grid grid-cols-5 items-stretch"
          >
            {(
              [
                { id: 'dashboard', label: 'Desk', icon: Home },
                { id: 'journal', label: 'Journal', icon: ClipboardList },
                { id: 'risk', label: 'Risk', icon: Shield },
                { id: 'analytics', label: 'Analytics', icon: BarChart2 },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = studentTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStudentTab(item.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'text-blue-600 dark:text-blue-400 font-semibold'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            {onOpenNewTrade ? (
              <button
                type="button"
                onClick={onOpenNewTrade}
                className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Log</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStudentTab('learning')}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap ${
                  studentTab === 'learning'
                    ? 'text-blue-600 dark:text-blue-400 font-semibold'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <BookOpen className="w-4 h-4" />
                <span>Learn</span>
              </button>
            )}
          </nav>
        )}
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import {
  ACTIVITY_CATEGORY_LABELS,
  buildAllUserActivities,
  type ActivityCategory,
} from '../../lib/activityFeed';
import { formatFirestoreDate } from '../../lib/firestore-helpers';

const CATEGORY_TEXT_CLASS: Record<ActivityCategory, string> = {
  trades: 'text-blue-600 dark:text-blue-400',
  charts: 'text-blue-600 dark:text-blue-400',
  capital: 'text-emerald-600 dark:text-emerald-400',
  psychology: 'text-zinc-700 dark:text-zinc-300',
  risk: 'text-red-600 dark:text-red-400',
  learning: 'text-amber-600 dark:text-amber-400',
  challenges: 'text-zinc-700 dark:text-zinc-300',
  profile: 'text-zinc-500 dark:text-zinc-400',
  admin: 'text-zinc-700 dark:text-zinc-300',
};

export const AdminActivityView: React.FC = () => {
  const {
    adminProfiles,
    adminUsers,
    adminAuditLogs,
    adminAllTrades,
    adminAllTradeEditLogs,
    adminAllScreenshots,
    adminAllAccounts,
    adminAllTransactions,
    adminAllPsychology,
    adminAllViolations,
    adminAllParticipants,
    adminAllAssignments,
    adminAllTradeReviews,
    adminAllMentorReviews,
    adminAllDailySummaries,
    adminAllMonthlyGoals,
    challengeCycles,
  } = useMentorship();

  const [userFilter, setUserFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ActivityCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(50);

  const allActivities = useMemo(
    () =>
      buildAllUserActivities({
        profiles: adminProfiles,
        users: adminUsers,
        auditLogs: adminAuditLogs,
        trades: adminAllTrades,
        tradeEditLogs: adminAllTradeEditLogs,
        screenshots: adminAllScreenshots,
        accounts: adminAllAccounts,
        transactions: adminAllTransactions,
        psychology: adminAllPsychology,
        violations: adminAllViolations,
        participants: adminAllParticipants,
        assignments: adminAllAssignments,
        tradeReviews: adminAllTradeReviews,
        mentorReviews: adminAllMentorReviews,
        cycles: challengeCycles,
        dailySummaries: adminAllDailySummaries,
        monthlyGoals: adminAllMonthlyGoals,
      }),
    [
      adminProfiles,
      adminUsers,
      adminAuditLogs,
      adminAllTrades,
      adminAllTradeEditLogs,
      adminAllScreenshots,
      adminAllAccounts,
      adminAllTransactions,
      adminAllPsychology,
      adminAllViolations,
      adminAllParticipants,
      adminAllAssignments,
      adminAllTradeReviews,
      adminAllMentorReviews,
      adminAllDailySummaries,
      adminAllMonthlyGoals,
      challengeCycles,
    ]
  );

  const distinctUsers = useMemo(() => {
    const map = new Map<string, { uid: string; label: string; count: number }>();
    for (const item of allActivities) {
      const existing = map.get(item.userId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(item.userId, {
          uid: item.userId,
          label: item.userName,
          count: 1,
        });
      }
    }
    adminProfiles.forEach((p) => {
      if (!map.has(p.uid)) {
        map.set(p.uid, { uid: p.uid, label: p.fullName, count: 0 });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [allActivities, adminProfiles]);

  const filteredActivities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allActivities.filter((item) => {
      if (userFilter !== 'all' && item.userId !== userFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (q) {
        const hay = `${item.userName} ${item.userEmail || ''} ${item.actionLabel} ${item.summary} ${item.targetId || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allActivities, userFilter, categoryFilter, searchQuery]);

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const todayCount = useMemo(
    () => allActivities.filter((a) => a.timestamp.slice(0, 10) === todayPrefix).length,
    [allActivities, todayPrefix]
  );
  const tradeAndChartCount = useMemo(
    () => allActivities.filter((a) => a.category === 'trades' || a.category === 'charts').length,
    [allActivities]
  );
  const capitalAndRiskCount = useMemo(
    () => allActivities.filter((a) => a.category === 'capital' || a.category === 'risk').length,
    [allActivities]
  );

  const visibleItems = filteredActivities.slice(0, visibleLimit);

  const exportCsv = () => {
    const header = ['Timestamp', 'User', 'Email', 'Category', 'Action', 'Details', 'ReferenceId'];
    const escapeCell = (val: unknown) => {
      let s = val === undefined || val === null ? '' : String(val);
      if (s && /^[\s\u0000-\u001F]*[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s.trim())) {
        s = `'${s}`;
      }
      return `"${s.replace(/"/g, '""')}"`;
    };
    const rows = filteredActivities.map((item) =>
      [
        item.timestamp,
        item.userName,
        item.userEmail || '',
        ACTIVITY_CATEGORY_LABELS[item.category],
        item.actionLabel,
        item.summary,
        item.targetId || '',
      ]
        .map(escapeCell)
        .join(',')
    );
    const csv = `\uFEFF${[header.join(','), ...rows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `all-user-activities-${new Date().toISOString().slice(0, 10)}.csv`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            All Users Activity Monitor
          </h1>
          <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 mt-1">
            Unified real-time stream of trades, chart uploads, capital movements, psychology check-ins, risk alerts, and profile changes across all users
          </p>
        </div>

        <button
          type="button"
          onClick={exportCsv}
          disabled={filteredActivities.length === 0}
          className="h-9 inline-flex items-center gap-2 px-3.5 text-xs font-medium rounded-lg bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-[#1F242D] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Export Activity CSV
        </button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 items-stretch">
        <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 flex flex-col justify-between">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Total Recorded Activities</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-1.5">
            {allActivities.length}
          </div>
          <div className="text-xs text-blue-600 dark:text-blue-400 mt-1.5 font-mono tabular-nums truncate">
            {todayCount} logged today
          </div>
        </div>

        <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 flex flex-col justify-between">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Tracked Users & Mentors</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-1.5">
            {distinctUsers.length}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 truncate">
            {distinctUsers.filter((u) => u.count > 0).length} with recorded events
          </div>
        </div>

        <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 flex flex-col justify-between">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Trade & Chart Activity</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-1.5">
            {tradeAndChartCount}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 truncate">
            Journal entries, edits & screenshots
          </div>
        </div>

        <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 flex flex-col justify-between">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Capital & Risk Events</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-1.5">
            {capitalAndRiskCount}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 truncate">
            Accounts, deposits, withdrawals & breaches
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-3.5 items-center">
        <div className="md:col-span-5 relative">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleLimit(50);
            }}
            placeholder="Search user name, email, instrument, action, or details..."
            className="w-full h-9 pl-8 pr-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <div className="md:col-span-4">
          <select
            aria-label="Filter activities by user"
            value={userFilter}
            onChange={(e) => {
              setUserFilter(e.target.value);
              setVisibleLimit(50);
            }}
            className="w-full h-9 px-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          >
            <option value="all">All Users ({allActivities.length} events)</option>
            {distinctUsers.map((u) => (
              <option key={u.uid} value={u.uid}>
                {u.label} ({u.count})
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <select
            aria-label="Filter activities by category"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value as typeof categoryFilter);
              setVisibleLimit(50);
            }}
            className="w-full h-9 px-3 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          >
            <option value="all">All Categories</option>
            {(Object.keys(ACTIVITY_CATEGORY_LABELS) as ActivityCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {ACTIVITY_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Activity Table */}
      <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Chronological User Activity Feed ({filteredActivities.length})
          </div>
          <div className="flex items-center gap-3">
            {userFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setUserFilter('all')}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
              >
                Show All Users
              </button>
            )}
            {(userFilter !== 'all' || categoryFilter !== 'all' || searchQuery.trim()) && (
              <button
                type="button"
                onClick={() => {
                  setUserFilter('all');
                  setCategoryFilter('all');
                  setSearchQuery('');
                  setVisibleLimit(50);
                }}
                className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 whitespace-nowrap shrink-0"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>

        {visibleItems.length === 0 ? (
          <div className="p-12 text-center text-xs text-zinc-500">
            No user activities match the active filters.
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-zinc-100 dark:divide-zinc-800/70">
              {visibleItems.map((item) => (
                <div key={item.id} className="p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`font-medium ${CATEGORY_TEXT_CLASS[item.category]}`}>
                      {ACTIVITY_CATEGORY_LABELS[item.category]}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-zinc-400 whitespace-nowrap">
                      {formatFirestoreDate(item.timestamp)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setUserFilter(item.userId)}
                      className="font-semibold text-zinc-900 dark:text-zinc-100 hover:text-blue-600 dark:hover:text-blue-400 text-left"
                    >
                      {item.userName}
                    </button>
                    <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                      {item.actionLabel}
                    </span>
                  </div>
                  {item.userEmail && item.userEmail !== item.userName && (
                    <div className="text-[11px] text-zinc-400 font-mono truncate">
                      {item.userEmail}
                    </div>
                  )}
                  <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed break-words">
                    {item.summary}
                    {item.targetId && (
                      <span className="ml-2 text-[11px] font-mono text-zinc-400">
                        #{item.targetId.slice(0, 12)}
                      </span>
                    )}
                  </p>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0D10] text-zinc-500 dark:text-zinc-400">
                    <th className="py-3 px-4 whitespace-nowrap">Timestamp</th>
                    <th className="py-3 px-3 whitespace-nowrap">User</th>
                    <th className="py-3 px-3 whitespace-nowrap">Category</th>
                    <th className="py-3 px-3 whitespace-nowrap">Action</th>
                    <th className="py-3 px-4">Activity Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60">
                  {visibleItems.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-zinc-50 dark:hover:bg-white/[0.03] align-top"
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                        {formatFirestoreDate(item.timestamp)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setUserFilter(item.userId)}
                          className="font-semibold text-zinc-900 dark:text-zinc-100 hover:text-blue-600 dark:hover:text-blue-400 text-left"
                        >
                          {item.userName}
                        </button>
                        {item.userEmail && item.userEmail !== item.userName && (
                          <div className="text-[11px] text-zinc-400 font-mono">
                            {item.userEmail}
                          </div>
                        )}
                      </td>
                      <td
                        className={`py-3 px-3 font-medium whitespace-nowrap ${CATEGORY_TEXT_CLASS[item.category]}`}
                      >
                        {ACTIVITY_CATEGORY_LABELS[item.category]}
                      </td>
                      <td className="py-3 px-3 font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap">
                        {item.actionLabel}
                      </td>
                      <td className="py-3 px-4 text-zinc-600 dark:text-zinc-300 leading-relaxed min-w-[260px]">
                        <span>{item.summary}</span>
                        {item.targetId && (
                          <span className="ml-2 text-[11px] font-mono text-zinc-400">
                            #{item.targetId.slice(0, 12)}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {filteredActivities.length > visibleLimit && (
          <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 text-center">
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + 50)}
              className="h-9 px-4 text-xs font-medium rounded-lg bg-zinc-100 dark:bg-[#1F242D] border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-[#272D38] whitespace-nowrap transition-colors"
            >
              Load 50 More ({filteredActivities.length - visibleLimit} remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

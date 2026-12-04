import React, { useMemo, useState } from 'react';
import { Bell, Check, CheckCheck } from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import { formatFirestoreDate } from '../../lib/firestore-helpers';
import { markNotificationRead } from '../../services/mentorshipService';
import type { StudentTab } from '../AppShell';

export const NotificationsView: React.FC<{ onNavigate: (tab: StudentTab) => void }> = ({
  onNavigate,
}) => {
  const { notifications } = useMentorship();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [markingAll, setMarkingAll] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const items = useMemo(() => {
    const sorted = [...notifications].sort((a, b) =>
      String(b.createdAt).localeCompare(String(a.createdAt))
    );
    return filter === 'unread' ? sorted.filter((n) => !n.read) : sorted;
  }, [notifications, filter]);

  const markAllRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    setMarkingAll(true);
    setActionError(null);
    try {
      await Promise.all(unread.map((n) => markNotificationRead(n.id, true)));
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Unable to mark notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleToggleRead = async (id: string, read: boolean) => {
    setUpdatingId(id);
    setActionError(null);
    try {
      await markNotificationRead(id, read);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Unable to update notification status.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Notifications
          </h1>
          <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 mt-1">
            Mentor feedback alerts, risk rule notifications, weekly reviews, and programme updates
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex h-9 items-center gap-1 p-1 rounded-lg bg-zinc-200/70 dark:bg-[#0E1013] border border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`h-7 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === 'all'
                  ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`h-7 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === 'unread'
                  ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              Unread ({notifications.filter((n) => !n.read).length})
            </button>
          </div>
          <button
            type="button"
            disabled={markingAll || notifications.every((n) => n.read)}
            onClick={() => void markAllRead()}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#13161B] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-[#1B1F27] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
          >
            <CheckCheck className="w-3.5 h-3.5 shrink-0" />
            {markingAll ? 'Updating...' : 'Mark All Read'}
          </button>
        </div>
      </div>

      {actionError && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400">
          {actionError}
        </div>
      )}

      <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl divide-y divide-zinc-100 dark:divide-zinc-800/70">
        {items.length === 0 ? (
          <div className="p-12 text-center space-y-2.5 text-xs text-zinc-500 dark:text-zinc-400">
            <Bell className="w-7 h-7 mx-auto opacity-50" />
            <p>No notifications in this view.</p>
          </div>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              className={`p-5 flex flex-wrap items-start justify-between gap-4 ${
                !n.read ? 'bg-blue-50/50 dark:bg-blue-500/[0.04]' : ''
              }`}
            >
              <div className="space-y-1.5 max-w-2xl min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">{n.title}</span>
                  <span className="text-[11px] capitalize text-zinc-500 dark:text-zinc-400 font-medium">
                    · {n.type.replace('_', ' ')}
                  </span>
                  {!n.read && <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">· Unread</span>}
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">{n.message}</p>
                <div className="text-[11px] text-zinc-400 font-mono">
                  {formatFirestoreDate(n.createdAt)}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {n.linkTab && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.read) {
                        void handleToggleRead(n.id, true);
                      }
                      onNavigate(n.linkTab as StudentTab);
                    }}
                    className="h-8 px-3 text-xs font-medium rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1F242D] text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 transition-colors"
                  >
                    Open
                  </button>
                )}
                <button
                  type="button"
                  disabled={updatingId === n.id}
                  onClick={() => void handleToggleRead(n.id, !n.read)}
                  className="h-8 w-8 inline-flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-[#1B1F27] disabled:opacity-50 shrink-0 transition-colors"
                  title={n.read ? 'Mark unread' : 'Mark read'}
                >
                  <Check className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

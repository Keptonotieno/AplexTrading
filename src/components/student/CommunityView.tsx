import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, Megaphone, ShieldCheck, Users } from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import { formatFirestoreDate } from '../../lib/firestore-helpers';
import { updateStudentProfile } from '../../services/mentorshipService';

type RankMetric =
  | 'overallScore'
  | 'growthPercent'
  | 'riskScore'
  | 'disciplineScore'
  | 'consistencyScore'
  | 'improvementDelta';

export const CommunityView: React.FC = () => {
  const {
    firebaseUser,
    studentProfile,
    privateInfo,
    leaderboardEntries,
    announcements,
    systemSettings,
  } = useMentorship();

  const [rankBy, setRankBy] = useState<RankMetric>('overallScore');
  const [toggling, setToggling] = useState(false);
  const [optInError, setOptInError] = useState<string | null>(null);

  const optedIn = Boolean(studentProfile?.publicLeaderboardOptIn);
  const minTrades = systemSettings.minTradesForLeaderboard ?? 5;

  const ranked = useMemo(() => {
    return leaderboardEntries
      .filter((e) => e.optedIn && e.eligibleTradesCount >= minTrades)
      .sort((a, b) => (b[rankBy] ?? 0) - (a[rankBy] ?? 0));
  }, [leaderboardEntries, rankBy, minTrades]);

  const handleToggleOptIn = async () => {
    if (!firebaseUser || !studentProfile) return;
    setToggling(true);
    setOptInError(null);
    try {
      await updateStudentProfile({
        uid: firebaseUser.uid,
        fullName: studentProfile.fullName,
        experienceLevel: studentProfile.experienceLevel,
        preferredInstruments: studentProfile.preferredInstruments,
        brokerName: studentProfile.brokerName,
        publicLeaderboardOptIn: !optedIn,
        phone: privateInfo?.phone,
        country: privateInfo?.country || 'Global',
        email: privateInfo?.email || firebaseUser.email || 'trader@example.com',
        completedLessonIds: studentProfile.completedLessonIds,
      });
    } catch (err: unknown) {
      setOptInError(err instanceof Error ? err.message : 'Unable to update public ranking preference.');
    } finally {
      setToggling(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Community & Approved Rankings
          </h1>
          <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 mt-1">
            Privacy-first rankings · Private journals, screenshots, and monetary account balances are never exposed
          </p>
        </div>

        {studentProfile && (
          <button
            type="button"
            disabled={toggling}
            onClick={() => void handleToggleOptIn()}
            className="h-9 inline-flex items-center gap-2 px-3.5 text-xs font-medium rounded-lg bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-[#1B1F27] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {optedIn && (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <span>
              {toggling
                ? 'Updating...'
                : optedIn
                ? 'Public Rankings: Opted In'
                : 'Opt Into Public Rankings'}
            </span>
          </button>
        )}
      </div>

      {optInError && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400">
          {optInError}
        </div>
      )}

      {/* Scoring Methodology Banner */}
      <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
          <ShieldCheck className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
          Multi-Factor Scoring Methodology (Minimum {minTrades} closed trades required)
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800 border-t border-zinc-200 dark:border-zinc-800 pt-4 text-xs">
          <div className="py-2 lg:py-0 lg:pr-4">
            <div className="text-zinc-500 dark:text-zinc-400">Risk Management</div>
            <div className="text-base font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100 mt-1">
              {systemSettings.weightRiskManagement}%
            </div>
          </div>
          <div className="py-2 lg:py-0 lg:px-4">
            <div className="text-zinc-500 dark:text-zinc-400">Trading Discipline</div>
            <div className="text-base font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100 mt-1">
              {systemSettings.weightDiscipline}%
            </div>
          </div>
          <div className="py-2 lg:py-0 lg:px-4">
            <div className="text-zinc-500 dark:text-zinc-400">Consistency</div>
            <div className="text-base font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100 mt-1">
              {systemSettings.weightConsistency}%
            </div>
          </div>
          <div className="py-2 lg:py-0 lg:px-4">
            <div className="text-zinc-500 dark:text-zinc-400">Risk-Adj. Profit</div>
            <div className="text-base font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100 mt-1">
              {systemSettings.weightProfitability}%
            </div>
          </div>
          <div className="py-2 lg:py-0 lg:pl-4">
            <div className="text-zinc-500 dark:text-zinc-400">Journal Completion</div>
            <div className="text-base font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100 mt-1">
              {systemSettings.weightJournalCompletion}%
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Leaderboard Table */}
        <div className="lg:col-span-8 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Award className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
              Verified Community Leaderboard
            </h2>
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800">
              {([
                ['overallScore', 'Overall'],
                ['growthPercent', '% Growth'],
                ['riskScore', 'Risk Mgmt'],
                ['disciplineScore', 'Discipline'],
                ['consistencyScore', 'Consistency'],
                ['improvementDelta', 'Most Improved'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setRankBy(key)}
                  className={`h-7 px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    rankBy === key
                      ? 'bg-white dark:bg-[#1F242D] text-zinc-900 dark:text-zinc-100 shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {ranked.length === 0 ? (
            <div className="py-10 text-center space-y-2 text-xs text-zinc-500 dark:text-zinc-400">
              <Users className="w-7 h-7 mx-auto opacity-50" />
              <p>
                No opted-in students meet the {minTrades}-trade verification threshold yet.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400">
                    <th className="pb-2">#</th>
                    <th className="pb-2">Trader</th>
                    <th className="pb-2 text-right">Overall</th>
                    <th className="pb-2 text-right">Growth %</th>
                    <th className="pb-2 text-right">Risk</th>
                    <th className="pb-2 text-right">Discipline</th>
                    <th className="pb-2 text-right">Win Rate</th>
                    <th className="pb-2 text-right">Trades</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  {ranked.map((entry, idx) => (
                    <tr key={entry.userId}>
                      <td className="py-3 font-mono font-bold text-zinc-500">{idx + 1}</td>
                      <td className="py-3 font-semibold text-zinc-900 dark:text-zinc-100">
                        {entry.displayAlias}
                      </td>
                      <td className="py-3 text-right font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                        {entry.overallScore.toFixed(1)}
                      </td>
                      <td
                        className={`py-3 text-right font-mono tabular-nums ${
                          entry.growthPercent >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {entry.growthPercent >= 0 ? '+' : ''}
                        {entry.growthPercent.toFixed(1)}%
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums">
                        {entry.riskScore.toFixed(0)}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums">
                        {entry.disciplineScore.toFixed(0)}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums">
                        {entry.winRate.toFixed(1)}%
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums text-zinc-500">
                        {entry.eligibleTradesCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Community Announcements & Mentorship Sessions */}
        <div className="lg:col-span-4 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-4">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
            Community Updates
          </h2>

          {announcements.length === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 py-6 text-center">
              No announcements or mentorship sessions posted yet.
            </p>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
              {announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="py-3 first:pt-0 last:pb-0 space-y-1.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {ann.title}
                    </span>
                    <span className="text-[11px] capitalize text-blue-600 dark:text-blue-400 font-medium whitespace-nowrap shrink-0">
                      {ann.category}
                    </span>
                  </div>
                  <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">{ann.body}</p>
                  <div className="text-[11px] text-zinc-400">
                    {ann.authorName} · {formatFirestoreDate(ann.createdAt)}
                    {ann.sessionDate ? ` · Session: ${ann.sessionDate}` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

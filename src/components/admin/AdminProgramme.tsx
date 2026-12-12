import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Edit3, Plus, Trash2, Users } from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import { exportPerformanceReportPdf } from '../../lib/exporters';
import { formatFirestoreDate } from '../../lib/firestore-helpers';
import {
  computeChallengeProgress,
  computePortfolioMetrics,
  formatCurrency,
  formatPlainCurrency,
} from '../../lib/forexCalculations';
import {
  adminEvaluateChallengeParticipant,
  adminPublishAnnouncement,
  adminReviewAssignment,
  adminSaveChallengeCycle,
  adminSaveLearningMaterial,
  adminSaveMentorReport,
  adminSaveSystemSettings,
} from '../../services/mentorshipService';
import type {
  AnnouncementItem,
  ChallengeCycle,
  ChallengeParticipant,
  LearningMaterial,
  QuizQuestion,
} from '../../types/domain';

export const AdminChallengesView: React.FC = () => {
  const {
    firebaseUser,
    challengeCycles,
    adminAllParticipants,
    adminAllTrades,
    adminAllAccounts,
    riskPolicy,
  } = useMentorship();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [durationDays, setDurationDays] = useState(30);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [targetGrowth, setTargetGrowth] = useState('');
  const [maxDd, setMaxDd] = useState(String(riskPolicy.maxDrawdownPercent));
  const [maxRisk, setMaxRisk] = useState(String(riskPolicy.maxRiskPerTradePercent));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [evalNotice, setEvalNotice] = useState<string | null>(null);
  const [expandedCycleId, setExpandedCycleId] = useState<string | null>(null);
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [evalDrafts, setEvalDrafts] = useState<
    Record<string, { status: ChallengeParticipant['status']; mentorEvaluation: string }>
  >({});

  useEffect(() => {
    setMaxDd(String(riskPolicy.maxDrawdownPercent));
    setMaxRisk(String(riskPolicy.maxRiskPerTradePercent));
  }, [riskPolicy]);

  const getEvalDraft = (participant: ChallengeParticipant) =>
    evalDrafts[participant.id] ?? {
      status: participant.status,
      mentorEvaluation: participant.mentorEvaluation || '',
    };

  const updateEvalDraft = (
    participant: ChallengeParticipant,
    patch: Partial<{ status: ChallengeParticipant['status']; mentorEvaluation: string }>
  ) => {
    setEvalDrafts((prev) => {
      const current = prev[participant.id] ?? {
        status: participant.status,
        mentorEvaluation: participant.mentorEvaluation || '',
      };
      return {
        ...prev,
        [participant.id]: { ...current, ...patch },
      };
    });
  };

  const handleEvaluateParticipant = async (
    participant: ChallengeParticipant,
    liveCurrentBalance: number
  ) => {
    if (!firebaseUser) return;
    const draft = getEvalDraft(participant);
    setEvaluatingId(participant.id);
    setError(null);
    setEvalNotice(null);
    try {
      await adminEvaluateChallengeParticipant({
        participant,
        status: draft.status,
        mentorEvaluation: draft.mentorEvaluation.trim(),
        closingBalance: draft.status === 'completed' ? liveCurrentBalance : undefined,
        mentorId: firebaseUser.uid,
      });
      setEvalNotice(`Saved evaluation for ${participant.studentName}.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save participant evaluation.');
    } finally {
      setEvaluatingId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!title.trim()) {
      setError('Enter a cycle title.');
      return;
    }
    const startParsed = new Date(`${startDate}T00:00:00Z`);
    if (!Number.isFinite(startParsed.getTime())) {
      setError('Enter a valid challenge start date.');
      return;
    }
    const parsedGrowth = targetGrowth === '' ? 5 : Number(targetGrowth);
    const parsedDd = maxDd === '' ? riskPolicy.maxDrawdownPercent : Number(maxDd);
    const parsedRisk = maxRisk === '' ? riskPolicy.maxRiskPerTradePercent : Number(maxRisk);
    if (!Number.isFinite(parsedGrowth) || !Number.isFinite(parsedDd) || !Number.isFinite(parsedRisk)) {
      setError('Challenge targets and limits must be valid numbers.');
      return;
    }
    setSaving(true);
    setError(null);
    setEvalNotice(null);
    try {
      const end = new Date(startParsed.getTime() + durationDays * 86400000)
        .toISOString()
        .slice(0, 10);
      await adminSaveChallengeCycle({
        title: title.trim(),
        description: description.trim() || undefined,
        durationDays,
        startDate,
        endDate: end,
        status: 'active',
        targetGrowthPercent: parsedGrowth,
        maxDrawdownPercent: parsedDd,
        maxRiskPerTradePercent: parsedRisk,
        actorId: firebaseUser.uid,
      });
      setTitle('');
      setDescription('');
      setTargetGrowth('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to create challenge cycle.');
    } finally {
      setSaving(false);
    }
  };

  const extendTo60Days = async (cyc: ChallengeCycle) => {
    if (!firebaseUser) return;
    const startParsed = new Date(`${cyc.startDate.slice(0, 10)}T00:00:00Z`);
    if (!Number.isFinite(startParsed.getTime())) {
      setError('Challenge cycle has an invalid start date.');
      return;
    }
    setError(null);
    try {
      const newEnd = new Date(startParsed.getTime() + 60 * 86400000)
        .toISOString()
        .slice(0, 10);
      await adminSaveChallengeCycle({
        existing: cyc,
        title: cyc.title,
        description: cyc.description,
        durationDays: 60,
        startDate: cyc.startDate,
        endDate: newEnd,
        status: cyc.status,
        targetGrowthPercent: cyc.targetGrowthPercent,
        maxDrawdownPercent: cyc.maxDrawdownPercent,
        maxRiskPerTradePercent: cyc.maxRiskPerTradePercent,
        actorId: firebaseUser.uid,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to extend challenge cycle.');
    }
  };

  const setCycleStatus = async (cyc: ChallengeCycle, status: ChallengeCycle['status']) => {
    if (!firebaseUser) return;
    setError(null);
    try {
      await adminSaveChallengeCycle({
        existing: cyc,
        title: cyc.title,
        description: cyc.description,
        durationDays: cyc.durationDays,
        startDate: cyc.startDate,
        endDate: cyc.endDate,
        status,
        targetGrowthPercent: cyc.targetGrowthPercent,
        maxDrawdownPercent: cyc.maxDrawdownPercent,
        maxRiskPerTradePercent: cyc.maxRiskPerTradePercent,
        actorId: firebaseUser.uid,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update challenge cycle status.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Challenge Cycle Manager
        </h1>
        <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 mt-1">
          Launch recurring 30-day cycles, inspect live participant progress, and issue mentor evaluations
        </p>
      </div>

      {evalNotice && (
        <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-600 dark:text-emerald-400">
          {evalNotice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        <form
          onSubmit={handleCreate}
          className="lg:col-span-5 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 md:p-6 space-y-4 text-xs"
        >
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Create New Challenge Cycle
          </h2>
          {error && (
            <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400">
              {error}
            </div>
          )}
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Cycle Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Q2 Consistency Challenge"
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Objectives & Focus Rules
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Cycle objectives and focus rules..."
              className="w-full px-3 py-2.5 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="min-w-0">
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Start Date
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-w-0 h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div className="min-w-0">
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Duration (Days)
              </label>
              <select
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                className="w-full min-w-0 h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value={30}>30 Days (Default)</option>
                <option value={60}>60 Days</option>
                <option value={90}>90 Days</option>
              </select>
            </div>
            <div className="min-w-0">
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Target Growth %
              </label>
              <input
                type="number"
                required
                step="0.5"
                value={targetGrowth}
                onChange={(e) => setTargetGrowth(e.target.value)}
                placeholder="e.g. 5"
                className="w-full min-w-0 h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div className="min-w-0">
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Max Drawdown %
              </label>
              <input
                type="number"
                required
                step="0.5"
                value={maxDd}
                onChange={(e) => setMaxDd(e.target.value)}
                className="w-full min-w-0 h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div className="sm:col-span-2 min-w-0">
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Max Risk Per Trade %
              </label>
              <input
                type="number"
                required
                step="0.1"
                value={maxRisk}
                onChange={(e) => setMaxRisk(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full h-10 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-medium whitespace-nowrap transition-colors"
          >
            {saving ? 'Creating Cycle...' : 'Launch Challenge Cycle'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-3.5">
          {challengeCycles.map((cyc) => {
            const participants = adminAllParticipants.filter((p) => p.cycleId === cyc.id);
            const isExpanded = expandedCycleId === cyc.id;
            return (
              <div
                key={cyc.id}
                className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                      {cyc.title}
                    </div>
                    <div className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {cyc.startDate} → {cyc.endDate} ({cyc.durationDays}d) · {participants.length} Participants
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedCycleId(isExpanded ? null : cyc.id)}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D10] text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-[#1A1F29] font-medium whitespace-nowrap transition-colors"
                    >
                      <Users className="w-3.5 h-3.5 shrink-0" />
                      Participants ({participants.length})
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      )}
                    </button>
                    {cyc.durationDays < 60 && cyc.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => extendTo60Days(cyc)}
                        className="h-8 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#1F242D] text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-[#272D38] font-medium whitespace-nowrap transition-colors"
                      >
                        Extend to 60 Days
                      </button>
                    )}
                    {cyc.status !== 'closed' ? (
                      <button
                        type="button"
                        onClick={() => setCycleStatus(cyc, 'closed')}
                        className="h-8 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-medium whitespace-nowrap transition-colors"
                      >
                        Close Cycle
                      </button>
                    ) : (
                      <span className="text-zinc-400 font-medium whitespace-nowrap">Closed</span>
                    )}
                  </div>
                </div>
                <div className="border-t border-zinc-100 dark:border-zinc-800/70 pt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-1.5 sm:gap-3 font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  <div>Target: +{cyc.targetGrowthPercent}%</div>
                  <div>Max DD: {cyc.maxDrawdownPercent}%</div>
                  <div>Risk/Trade: {cyc.maxRiskPerTradePercent}%</div>
                </div>

                {isExpanded && (
                  <div className="border-t border-zinc-200 dark:border-zinc-800 pt-3.5 space-y-3">
                    {participants.length === 0 ? (
                      <p className="text-zinc-500 dark:text-zinc-400 py-2">
                        No students have enrolled in this challenge cycle yet.
                      </p>
                    ) : (
                      participants.map((p) => {
                        const account = adminAllAccounts.find((a) => a.id === p.accountId);
                        const currency = account?.currency || 'USD';
                        const studentTrades = adminAllTrades.filter((t) => t.userId === p.userId);
                        const liveReport = computeChallengeProgress({
                          cycle: cyc,
                          participation: p,
                          account,
                          trades: studentTrades,
                          riskPolicy,
                        });
                        const draft = getEvalDraft(p);
                        const stateTone =
                          liveReport.challengeState === 'Passed'
                            ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                            : liveReport.challengeState === 'Breached'
                            ? 'text-red-600 dark:text-red-400 bg-red-500/10 border-red-500/20'
                            : liveReport.challengeState === 'At Risk'
                            ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20'
                            : 'text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20';

                        return (
                          <div
                            key={p.id}
                            className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#0B0D10] p-3.5 sm:p-4 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                                  {p.studentName}
                                  {account && (
                                    <span className="font-normal text-zinc-500 dark:text-zinc-400 ml-1.5">
                                      ({account.name} · {currency})
                                    </span>
                                  )}
                                </div>
                                <div className="font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                                  Open {formatPlainCurrency(liveReport.openingBalance, currency)} → Live{' '}
                                  {formatPlainCurrency(liveReport.currentBalance, currency)} ·{' '}
                                  {liveReport.tradesCount} closed ({liveReport.winRate}% WR)
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded border text-[11px] font-medium whitespace-nowrap ${stateTone}`}
                              >
                                {liveReport.challengeState}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono tabular-nums text-[11px] text-zinc-600 dark:text-zinc-300 border-y border-zinc-200/80 dark:border-zinc-800 py-2">
                              <div>
                                Net P/L:{' '}
                                <span
                                  className={
                                    liveReport.netPnl >= 0
                                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                      : 'text-red-600 dark:text-red-400 font-semibold'
                                  }
                                >
                                  {formatCurrency(liveReport.netPnl, currency)}
                                </span>
                              </div>
                              <div>
                                Growth: {liveReport.growthPercent >= 0 ? '+' : ''}
                                {liveReport.growthPercent}%
                              </div>
                              <div>Max DD: {liveReport.cycleMaxDrawdownPercent}%</div>
                              <div>Violations: {liveReport.ruleViolationsCount}</div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start">
                              <div className="sm:col-span-4">
                                <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                                  Participation Status
                                </label>
                                <select
                                  value={draft.status}
                                  onChange={(e) =>
                                    updateEvalDraft(p, {
                                      status: e.target.value as ChallengeParticipant['status'],
                                    })
                                  }
                                  className="w-full h-9 px-2.5 rounded-lg bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                                >
                                  <option value="active">Active</option>
                                  <option value="completed">Completed</option>
                                  <option value="withdrawn">Withdrawn</option>
                                </select>
                              </div>
                              <div className="sm:col-span-8">
                                <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                                  Mentor Evaluation Notes
                                </label>
                                <textarea
                                  rows={2}
                                  maxLength={1500}
                                  value={draft.mentorEvaluation}
                                  onChange={(e) =>
                                    updateEvalDraft(p, { mentorEvaluation: e.target.value })
                                  }
                                  placeholder="Write mentor feedback on risk discipline, consistency, and cycle outcome..."
                                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                                />
                              </div>
                            </div>

                            <div className="flex justify-end">
                              <button
                                type="button"
                                disabled={evaluatingId === p.id}
                                onClick={() =>
                                  handleEvaluateParticipant(p, liveReport.currentBalance)
                                }
                                className="h-8 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-medium whitespace-nowrap transition-colors"
                              >
                                {evaluatingId === p.id ? 'Saving...' : 'Save Evaluation'}
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const AdminLearningCmsView: React.FC = () => {
  const { firebaseUser, learningMaterials, adminAllAssignments } = useMentorship();

  const [editingMaterialId, setEditingMaterialId] = useState<string | null>(null);
  const editingMaterial = useMemo(
    () => (editingMaterialId ? learningMaterials.find((m) => m.id === editingMaterialId) ?? null : null),
    [editingMaterialId, learningMaterials]
  );
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [type, setType] = useState<LearningMaterial['type']>('lesson');
  const [difficulty, setDifficulty] = useState<LearningMaterial['difficulty']>('foundation');
  const [duration, setDuration] = useState('');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [published, setPublished] = useState(true);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [feedbackMap, setFeedbackMap] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [cmsError, setCmsError] = useState<string | null>(null);
  const [cmsNotice, setCmsNotice] = useState<string | null>(null);

  const resetForm = () => {
    setEditingMaterialId(null);
    setTitle('');
    setCategory('');
    setType('lesson');
    setDifficulty('foundation');
    setDuration('');
    setSummary('');
    setContent('');
    setVideoUrl('');
    setPublished(true);
    setQuizQuestions([]);
  };

  const startEdit = (mat: LearningMaterial) => {
    setEditingMaterialId(mat.id);
    setTitle(mat.title);
    setCategory(mat.category);
    setType(mat.type);
    setDifficulty(mat.difficulty);
    setDuration(String(mat.durationMinutes));
    setSummary(mat.summary);
    setContent(mat.content || '');
    setVideoUrl(mat.videoUrl || '');
    setPublished(mat.published);
    setQuizQuestions(
      mat.quizQuestions?.length
        ? mat.quizQuestions.map((q) => ({
            question: q.question,
            options: [...q.options],
            correctIndex: q.correctIndex,
          }))
        : []
    );
    setCmsError(null);
    setCmsNotice(null);
  };

  const addQuizQuestion = () => {
    if (quizQuestions.length >= 20) return;
    setQuizQuestions((prev) => [
      ...prev,
      { question: '', options: ['', ''], correctIndex: 0 },
    ]);
  };

  const removeQuizQuestion = (qIdx: number) => {
    setQuizQuestions((prev) => prev.filter((_, i) => i !== qIdx));
  };

  const updateQuestionText = (qIdx: number, question: string) => {
    setQuizQuestions((prev) =>
      prev.map((q, i) => (i === qIdx ? { ...q, question } : q))
    );
  };

  const addQuizOption = (qIdx: number) => {
    setQuizQuestions((prev) =>
      prev.map((q, i) =>
        i === qIdx && q.options.length < 4
          ? { ...q, options: [...q.options, ''] }
          : q
      )
    );
  };

  const removeQuizOption = (qIdx: number, oIdx: number) => {
    setQuizQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx || q.options.length <= 2) return q;
        const nextOptions = q.options.filter((_, idx) => idx !== oIdx);
        let nextCorrect = q.correctIndex;
        if (nextCorrect === oIdx) nextCorrect = 0;
        else if (nextCorrect > oIdx) nextCorrect -= 1;
        return {
          ...q,
          options: nextOptions,
          correctIndex: Math.min(nextCorrect, nextOptions.length - 1),
        };
      })
    );
  };

  const updateQuizOption = (qIdx: number, oIdx: number, value: string) => {
    setQuizQuestions((prev) =>
      prev.map((q, i) =>
        i === qIdx
          ? {
              ...q,
              options: q.options.map((opt, idx) => (idx === oIdx ? value : opt)),
            }
          : q
      )
    );
  };

  const setQuizCorrectIndex = (qIdx: number, oIdx: number) => {
    setQuizQuestions((prev) =>
      prev.map((q, i) => (i === qIdx ? { ...q, correctIndex: oIdx } : q))
    );
  };

  const handleTogglePublished = async (mat: LearningMaterial) => {
    if (!firebaseUser) return;
    setTogglingId(mat.id);
    setCmsError(null);
    setCmsNotice(null);
    try {
      await adminSaveLearningMaterial({
        existing: mat,
        title: mat.title,
        category: mat.category,
        type: mat.type,
        durationMinutes: mat.durationMinutes,
        difficulty: mat.difficulty,
        summary: mat.summary,
        content: mat.content,
        videoUrl: mat.videoUrl,
        quizQuestions: mat.quizQuestions,
        published: !mat.published,
        orderIndex: mat.orderIndex,
        actorId: firebaseUser.uid,
      });
      if (editingMaterialId === mat.id) {
        setPublished(!mat.published);
      }
      setCmsNotice(
        `"${mat.title}" is now ${!mat.published ? 'published to students' : 'saved as draft'}.`
      );
    } catch (err: unknown) {
      setCmsError(err instanceof Error ? err.message : 'Unable to update publication status.');
    } finally {
      setTogglingId(null);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!title.trim() || !category.trim() || !summary.trim()) {
      setCmsError('Module title, category, and summary are required.');
      return;
    }
    const parsedDuration = duration === '' ? 20 : Math.round(Number(duration));
    if (!Number.isFinite(parsedDuration) || parsedDuration < 1 || parsedDuration > 600) {
      setCmsError('Duration must be between 1 and 600 minutes.');
      return;
    }
    const trimmedVideoUrl = videoUrl.trim();
    if (trimmedVideoUrl) {
      try {
        const parsed = new URL(trimmedVideoUrl);
        if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.username || parsed.password) {
          setCmsError('Video URL must be a valid https:// or http:// link without credentials.');
          return;
        }
      } catch {
        setCmsError('Video URL must be a valid https:// or http:// link.');
        return;
      }
    }

    let sanitizedQuizQuestions: QuizQuestion[] | undefined;
    if (type === 'quiz') {
      if (quizQuestions.length === 0) {
        setCmsError('Add at least one quiz question before publishing a Quiz module.');
        return;
      }
      sanitizedQuizQuestions = [];
      for (let i = 0; i < quizQuestions.length; i++) {
        const q = quizQuestions[i];
        const qText = q.question.trim();
        const opts = q.options.map((o) => o.trim()).filter(Boolean);
        if (!qText || opts.length < 2) {
          setCmsError(`Question ${i + 1} needs a question prompt and at least 2 answer options.`);
          return;
        }
        if (q.options.some((o) => !o.trim())) {
          setCmsError(`Fill in all answer options on Question ${i + 1} or remove empty options.`);
          return;
        }
        sanitizedQuizQuestions.push({
          question: qText,
          options: opts,
          correctIndex: Math.max(0, Math.min(q.correctIndex, opts.length - 1)),
        });
      }
    }

    setSaving(true);
    setCmsError(null);
    setCmsNotice(null);
    try {
      await adminSaveLearningMaterial({
        existing: editingMaterial ?? undefined,
        title: title.trim(),
        category: category.trim(),
        type,
        durationMinutes: parsedDuration,
        difficulty,
        summary: summary.trim(),
        content: content.trim() || undefined,
        videoUrl: trimmedVideoUrl || undefined,
        quizQuestions: sanitizedQuizQuestions,
        published,
        orderIndex: editingMaterial ? editingMaterial.orderIndex : learningMaterials.length + 1,
        actorId: firebaseUser.uid,
      });
      const actionLabel = editingMaterial ? 'updated' : published ? 'published' : 'saved as draft';
      resetForm();
      setCmsNotice(`Learning module ${actionLabel}.`);
    } catch (err: unknown) {
      setCmsError(err instanceof Error ? err.message : 'Unable to save learning module.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Learning Centre Management
        </h1>
        <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 mt-1">
          Publish lessons, video briefings, interactive quizzes, and review student exercise submissions
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        <form
          onSubmit={handlePublish}
          className="lg:col-span-5 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 md:p-6 space-y-4 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {editingMaterial ? 'Edit Learning Material' : 'Publish Learning Material'}
            </h2>
            {editingMaterial && (
              <button
                type="button"
                onClick={resetForm}
                className="text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200 font-medium whitespace-nowrap"
              >
                Cancel Edit
              </button>
            )}
          </div>
          {cmsError && (
            <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400">
              {cmsError}
            </div>
          )}
          {cmsNotice && (
            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400">
              {cmsNotice}
            </div>
          )}
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Module Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Lesson or Exercise Title"
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="min-w-0">
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Category
              </label>
              <input
                type="text"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Risk Control"
                className="w-full min-w-0 h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div className="min-w-0">
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Format
              </label>
              <select
                value={type}
                onChange={(e) => {
                  const nextType = e.target.value as LearningMaterial['type'];
                  setType(nextType);
                  if (nextType === 'quiz' && quizQuestions.length === 0) {
                    setQuizQuestions([{ question: '', options: ['', ''], correctIndex: 0 }]);
                  }
                }}
                className="w-full min-w-0 h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="lesson">Lesson</option>
                <option value="video">Video Resource</option>
                <option value="exercise">Practical Exercise</option>
                <option value="quiz">Quiz</option>
              </select>
            </div>
            <div className="min-w-0">
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Difficulty
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as LearningMaterial['difficulty'])}
                className="w-full min-w-0 h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="foundation">Foundation</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>
            <div className="min-w-0">
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Duration (min)
              </label>
              <input
                type="number"
                min="1"
                max="600"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                placeholder="20"
                className="w-full min-w-0 h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Concise Summary
            </label>
            <input
              type="text"
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Key takeaway for students"
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Video Link URL (Optional)
            </label>
            <input
              type="url"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://..."
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Lesson Content / Exercise Prompt
            </label>
            <textarea
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Detailed lesson content or exercise prompt..."
              className="w-full px-3 py-2.5 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          {type === 'quiz' && (
            <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                    Quiz Questions ({quizQuestions.length}/20)
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Select the radio button next to each correct answer
                  </div>
                </div>
                <button
                  type="button"
                  disabled={quizQuestions.length >= 20}
                  onClick={addQuizQuestion}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D10] text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-[#1A1F29] disabled:opacity-50 font-medium whitespace-nowrap transition-colors"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  Add Question
                </button>
              </div>

              <div className="space-y-3">
                {quizQuestions.map((q, qIdx) => (
                  <div
                    key={qIdx}
                    className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#0B0D10] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                        Question {qIdx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeQuizQuestion(qIdx)}
                        className="inline-flex items-center gap-1 text-[11px] text-red-600 dark:text-red-400 hover:underline"
                      >
                        <Trash2 className="w-3 h-3 shrink-0" />
                        Remove
                      </button>
                    </div>
                    <input
                      type="text"
                      value={q.question}
                      onChange={(e) => updateQuestionText(qIdx, e.target.value)}
                      placeholder="Enter quiz question..."
                      className="w-full h-9 px-3 rounded-lg bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                    <div className="space-y-2">
                      {q.options.map((opt, oIdx) => (
                        <div key={oIdx} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`builder_q_${qIdx}`}
                            checked={q.correctIndex === oIdx}
                            onChange={() => setQuizCorrectIndex(qIdx, oIdx)}
                            title="Mark as correct option"
                            className="text-blue-600 shrink-0"
                          />
                          <input
                            type="text"
                            value={opt}
                            onChange={(e) => updateQuizOption(qIdx, oIdx, e.target.value)}
                            placeholder={`Option ${oIdx + 1}`}
                            className="flex-1 h-8 px-2.5 rounded-lg bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                          />
                          {q.options.length > 2 && (
                            <button
                              type="button"
                              onClick={() => removeQuizOption(qIdx, oIdx)}
                              aria-label={`Remove option ${oIdx + 1}`}
                              className="p-1 text-zinc-400 hover:text-red-500 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                      {q.options.length < 4 && (
                        <button
                          type="button"
                          onClick={() => addQuizOption(qIdx)}
                          className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          + Add Option
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={published}
              onChange={(e) => setPublished(e.target.checked)}
              className="rounded border-zinc-300 dark:border-zinc-700 text-blue-600"
            />
            <span className="text-zinc-700 dark:text-zinc-300 font-medium">
              Publish immediately (visible in Student Learning Centre)
            </span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full h-10 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-medium whitespace-nowrap transition-colors"
          >
            {saving
              ? 'Saving...'
              : editingMaterial
              ? 'Save Module Changes'
              : published
              ? 'Publish Module'
              : 'Save Draft Module'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 md:p-6 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Curriculum Modules ({learningMaterials.length})
            </h2>
            {learningMaterials.length === 0 ? (
              <p className="text-zinc-500">No curriculum modules created yet.</p>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {learningMaterials.map((m) => (
                  <div
                    key={m.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {m.title}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                            m.published
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                          }`}
                        >
                          {m.published ? 'Published' : 'Draft'}
                        </span>
                      </div>
                      <div className="text-zinc-500 dark:text-zinc-400 mt-0.5 capitalize">
                        {m.type} · {m.category} · {m.durationMinutes}m
                        {m.type === 'quiz' && m.quizQuestions?.length
                          ? ` · ${m.quizQuestions.length} Qs`
                          : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEdit(m)}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D10] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#1A1F29] font-medium whitespace-nowrap transition-colors"
                      >
                        <Edit3 className="w-3 h-3 shrink-0" />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={togglingId === m.id}
                        onClick={() => handleTogglePublished(m)}
                        className="h-7 px-2.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#1F242D] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-[#272D38] disabled:opacity-50 font-medium whitespace-nowrap transition-colors"
                      >
                        {togglingId === m.id
                          ? '...'
                          : m.published
                          ? 'Unpublish'
                          : 'Publish'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 md:p-6 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Student Exercise & Quiz Submissions ({adminAllAssignments.length})
            </h2>
            {adminAllAssignments.length === 0 ? (
              <p className="text-zinc-500">No submissions received yet.</p>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {adminAllAssignments.map((sub) => (
                  <div key={sub.id} className="py-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                      <span className="text-zinc-900 dark:text-zinc-100">
                        {sub.studentName} · {sub.materialTitle}
                      </span>
                      <div className="flex items-center gap-2.5 shrink-0">
                        {sub.quizScore !== undefined && (
                          <span className="font-mono tabular-nums px-2 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[11px]">
                            Score: {sub.quizScore}%
                          </span>
                        )}
                        <span
                          className={`capitalize whitespace-nowrap ${
                            sub.status === 'reviewed'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-blue-600 dark:text-blue-400'
                          }`}
                        >
                          {sub.status}
                        </span>
                      </div>
                    </div>
                    {sub.responseText && (
                      <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                        {sub.responseText}
                      </p>
                    )}
                    {sub.mentorFeedback && (
                      <p className="text-emerald-600 dark:text-emerald-400 text-[11px]">
                        Mentor Feedback: {sub.mentorFeedback}
                      </p>
                    )}
                    {sub.status === 'submitted' && firebaseUser && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="text"
                          value={feedbackMap[sub.id] || ''}
                          onChange={(e) =>
                            setFeedbackMap((prev) => ({ ...prev, [sub.id]: e.target.value }))
                          }
                          placeholder="Write mentor feedback..."
                          className="w-full sm:flex-1 min-w-0 h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            setCmsError(null);
                            setCmsNotice(null);
                            try {
                              await adminReviewAssignment({
                                submission: sub,
                                mentorId: firebaseUser.uid,
                                mentorFeedback: feedbackMap[sub.id] || 'Reviewed and approved.',
                              });
                              setCmsNotice(`Approved submission from ${sub.studentName}.`);
                            } catch (err: unknown) {
                              setCmsError(
                                err instanceof Error ? err.message : 'Unable to review submission.'
                              );
                            }
                          }}
                          className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium whitespace-nowrap shrink-0 transition-colors"
                        >
                          Approve
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const AdminReportsView: React.FC = () => {
  const {
    firebaseUser,
    studentProfile,
    adminProfiles,
    adminAllTrades,
    adminAllAccounts,
    adminAllTransactions,
    adminAllViolations,
    adminAllPsychology,
    adminAllMentorReviews,
    systemSettings,
  } = useMentorship();

  const [studentId, setStudentId] = useState(adminProfiles[0]?.uid || '');
  const [periodType, setPeriodType] = useState<'weekly' | 'monthly' | 'challenge'>('weekly');
  const [periodLabel, setPeriodLabel] = useState('');
  const [commonMistakes, setCommonMistakes] = useState('');
  const [psychObs, setPsychObs] = useState('');
  const [improvements, setImprovements] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [saving, setSaving] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportNotice, setReportNotice] = useState<string | null>(null);

  const selectedUid = studentId || adminProfiles[0]?.uid || '';
  const targetStudent = adminProfiles.find((p) => p.uid === selectedUid);

  const targetMetrics = useMemo(() => {
    if (!selectedUid) return null;
    return computePortfolioMetrics({
      trades: adminAllTrades.filter((t) => t.userId === selectedUid),
      accounts: adminAllAccounts.filter((a) => a.userId === selectedUid),
      transactions: adminAllTransactions.filter((tx) => tx.userId === selectedUid),
      violations: adminAllViolations.filter((v) => v.userId === selectedUid),
      assessments: adminAllPsychology.filter((a) => a.userId === selectedUid),
      settings: systemSettings,
    });
  }, [
    selectedUid,
    adminAllTrades,
    adminAllAccounts,
    adminAllTransactions,
    adminAllViolations,
    adminAllPsychology,
    systemSettings,
  ]);

  const handleGenerateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !targetStudent || !targetMetrics) return;
    if (!periodLabel.trim() || !recommendations.trim()) {
      setReportError('Period label and mentor recommendations are required.');
      return;
    }
    setSaving(true);
    setReportError(null);
    setReportNotice(null);
    try {
      await adminSaveMentorReport({
        studentId: targetStudent.uid,
        studentName: targetStudent.fullName,
        mentorId: firebaseUser.uid,
        mentorName: studentProfile?.fullName || firebaseUser.displayName || 'Mentor',
        periodType,
        periodLabel: periodLabel.trim(),
        totalTrades: targetMetrics.closedTradesCount,
        winningTrades: targetMetrics.winningTrades,
        losingTrades: targetMetrics.losingTrades,
        netPnl: targetMetrics.netPnl,
        accountGrowthPercent: targetMetrics.accountGrowthPercent,
        winRate: targetMetrics.winRate,
        avgRiskPercent: targetMetrics.avgRiskPercent,
        maxDrawdownPercent: targetMetrics.maxDrawdownPercent,
        bestInstrument: targetMetrics.bestInstrument || undefined,
        weakestInstrument: targetMetrics.weakestInstrument || undefined,
        commonMistakes: commonMistakes.trim() || undefined,
        riskViolationsCount: adminAllViolations.filter((v) => v.userId === selectedUid).length,
        psychologyObservations: psychObs.trim() || undefined,
        improvementsRequired: improvements.trim() || undefined,
        mentorRecommendations: recommendations.trim(),
      });
      setPeriodLabel('');
      setCommonMistakes('');
      setPsychObs('');
      setImprovements('');
      setRecommendations('');
      setReportNotice(`Evaluation report saved for ${targetStudent.fullName}.`);
    } catch (err: unknown) {
      setReportError(err instanceof Error ? err.message : 'Unable to save evaluation report.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Weekly & Monthly Evaluation Reports
        </h1>
        <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 mt-1">
          Generate individual student evaluations from verified trade telemetry and export PDF reports
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        <form
          onSubmit={handleGenerateReport}
          className="lg:col-span-6 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-4 text-xs"
        >
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Generate Evaluation Report
          </h2>
          {reportError && (
            <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400">
              {reportError}
            </div>
          )}
          {reportNotice && (
            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400">
              {reportNotice}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Student
              </label>
              <select
                value={selectedUid}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                {adminProfiles.map((p) => (
                  <option key={p.uid} value={p.uid}>
                    {p.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Evaluation Type
              </label>
              <select
                value={periodType}
                onChange={(e) => setPeriodType(e.target.value as typeof periodType)}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="weekly">Weekly Review</option>
                <option value="monthly">Monthly Evaluation</option>
                <option value="challenge">Challenge Cycle Evaluation</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Period Label
            </label>
            <input
              type="text"
              required
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              placeholder="e.g. Week 4 Review"
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          {targetMetrics && (
            <div className="border-y border-zinc-200 dark:border-zinc-800 py-3 grid grid-cols-2 sm:grid-cols-3 gap-3 font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
              <div>Trades: {targetMetrics.closedTradesCount}</div>
              <div>Win Rate: {targetMetrics.winRate}%</div>
              <div>Growth: {targetMetrics.accountGrowthPercent}%</div>
              <div>Best: {targetMetrics.bestInstrument || '—'}</div>
              <div>Weakest: {targetMetrics.weakestInstrument || '—'}</div>
              <div>Max DD: {targetMetrics.maxDrawdownPercent}%</div>
            </div>
          )}

          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Common Mistakes Observed
            </label>
            <textarea
              rows={2}
              value={commonMistakes}
              onChange={(e) => setCommonMistakes(e.target.value)}
              placeholder="Common trading mistakes observed..."
              className="w-full px-3 py-2 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Psychology & Discipline Notes
            </label>
            <textarea
              rows={2}
              value={psychObs}
              onChange={(e) => setPsychObs(e.target.value)}
              placeholder="Psychology & emotional discipline observations..."
              className="w-full px-3 py-2 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Areas Requiring Improvement
            </label>
            <textarea
              rows={2}
              value={improvements}
              onChange={(e) => setImprovements(e.target.value)}
              placeholder="Areas requiring improvement..."
              className="w-full px-3 py-2 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Mentor Recommendations & Next Focus Plan
            </label>
            <textarea
              rows={3}
              required
              value={recommendations}
              onChange={(e) => setRecommendations(e.target.value)}
              placeholder="Mentor recommendations and next-week focus plan *"
              className="w-full px-3 py-2 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <button
            type="submit"
            disabled={saving || !targetStudent}
            className="w-full h-10 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-medium whitespace-nowrap transition-colors"
          >
            {saving ? 'Saving & Notifying Student...' : 'Save Evaluation Report'}
          </button>
        </form>

        <div className="lg:col-span-6 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-3 text-xs">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Issued Mentor Reports ({adminAllMentorReviews.length})
          </h2>
          {adminAllMentorReviews.length === 0 ? (
            <p className="text-zinc-500 py-4">No evaluation reports issued yet.</p>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70 max-h-[540px] overflow-y-auto pr-1">
              {adminAllMentorReviews.map((rep) => (
                <div key={rep.id} className="py-3 space-y-1.5">
                  <div className="flex justify-between items-center gap-3">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {rep.studentName} · {rep.periodLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const stuAccounts = adminAllAccounts.filter((a) => a.userId === rep.studentId);
                        const stuCurrency =
                          stuAccounts.find((a) => a.isDefault)?.currency ||
                          stuAccounts[0]?.currency ||
                          'USD';
                        const stuMetrics = computePortfolioMetrics({
                          trades: adminAllTrades.filter((t) => t.userId === rep.studentId),
                          accounts: stuAccounts,
                          transactions: adminAllTransactions.filter((tx) => tx.userId === rep.studentId),
                          violations: adminAllViolations.filter((v) => v.userId === rep.studentId),
                          assessments: adminAllPsychology.filter((a) => a.userId === rep.studentId),
                          settings: systemSettings,
                        });
                        exportPerformanceReportPdf({
                          studentName: rep.studentName,
                          periodLabel: rep.periodLabel,
                          currency: stuCurrency,
                          metrics: stuMetrics,
                          review: rep,
                        });
                      }}
                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium whitespace-nowrap shrink-0"
                    >
                      Export PDF
                    </button>
                  </div>
                  <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    {rep.mentorRecommendations}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const AdminAnnouncementsView: React.FC = () => {
  const { firebaseUser, studentProfile, announcements } = useMentorship();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<AnnouncementItem['category']>('community');
  const [sessionDate, setSessionDate] = useState('');
  const [pinned, setPinned] = useState(true);
  const [saving, setSaving] = useState(false);
  const [announceError, setAnnounceError] = useState<string | null>(null);
  const [announceNotice, setAnnounceNotice] = useState<string | null>(null);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!title.trim() || !body.trim()) {
      setAnnounceError('Enter both an announcement headline and details.');
      return;
    }
    setSaving(true);
    setAnnounceError(null);
    setAnnounceNotice(null);
    try {
      await adminPublishAnnouncement({
        title: title.trim(),
        body: body.trim(),
        category,
        pinned,
        sessionDate: sessionDate || undefined,
        authorId: firebaseUser.uid,
        authorName: studentProfile?.fullName || firebaseUser.displayName || 'Mentor',
      });
      setTitle('');
      setBody('');
      setSessionDate('');
      setAnnounceNotice('Announcement published to cohort.');
    } catch (err: unknown) {
      setAnnounceError(err instanceof Error ? err.message : 'Unable to publish announcement.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Announcements & Mentorship Sessions
        </h1>
        <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 mt-1">
          Broadcast community updates, challenge milestones, and scheduled live review sessions
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        <form
          onSubmit={handlePublish}
          className="lg:col-span-5 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 md:p-6 space-y-4 text-xs"
        >
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Publish Announcement
          </h2>
          {announceError && (
            <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400">
              {announceError}
            </div>
          )}
          {announceNotice && (
            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400">
              {announceNotice}
            </div>
          )}
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Announcement Headline
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Headline for the cohort"
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="min-w-0">
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AnnouncementItem['category'])}
                className="w-full min-w-0 h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="community">Community</option>
                <option value="challenge">Challenge Milestone</option>
                <option value="education">Educational Update</option>
                <option value="session">Mentorship Session</option>
              </select>
            </div>
            <div className="min-w-0">
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Session Date (Optional)
              </label>
              <input
                type="date"
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                className="w-full min-w-0 h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Announcement Details
            </label>
            <textarea
              rows={4}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Announcement details..."
              className="w-full px-3 py-2.5 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <label className="flex items-start gap-2.5 cursor-pointer text-zinc-700 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
              className="mt-0.5 rounded border-zinc-300 text-blue-600 focus:ring-blue-600/20"
            />
            <span>Pin to top of Community Updates</span>
          </label>
          <button
            type="submit"
            disabled={saving}
            className="w-full h-10 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-medium whitespace-nowrap transition-colors"
          >
            {saving ? 'Publishing...' : 'Publish Announcement'}
          </button>
        </form>

        <div className="lg:col-span-7 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 md:p-6 space-y-3 text-xs">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Published Announcements ({announcements.length})
          </h2>
          {announcements.length === 0 ? (
            <p className="text-zinc-500 py-4">No announcements published yet.</p>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
              {announcements.map((a) => (
                <div key={a.id} className="py-3">
                  <div className="flex justify-between gap-3 font-semibold">
                    <span className="text-zinc-900 dark:text-zinc-100">{a.title}</span>
                    <span className="capitalize text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                      {a.category}
                    </span>
                  </div>
                  <p className="text-zinc-600 dark:text-zinc-300 mt-1 leading-relaxed">
                    {a.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const AdminAuditAndSettingsView: React.FC = () => {
  const { firebaseUser, systemSettings, adminAuditLogs } = useMentorship();
  const [wRisk, setWRisk] = useState(String(systemSettings.weightRiskManagement));
  const [wDisc, setWDisc] = useState(String(systemSettings.weightDiscipline));
  const [wCons, setWCons] = useState(String(systemSettings.weightConsistency));
  const [wProf, setWProf] = useState(String(systemSettings.weightProfitability));
  const [wJour, setWJour] = useState(String(systemSettings.weightJournalCompletion));
  const [minTrades, setMinTrades] = useState(String(systemSettings.minTradesForLeaderboard));
  const [saved, setSaved] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [logSearch, setLogSearch] = useState('');
  const [targetFilter, setTargetFilter] = useState<string>('all');

  useEffect(() => {
    setWRisk(String(systemSettings.weightRiskManagement));
    setWDisc(String(systemSettings.weightDiscipline));
    setWCons(String(systemSettings.weightConsistency));
    setWProf(String(systemSettings.weightProfitability));
    setWJour(String(systemSettings.weightJournalCompletion));
    setMinTrades(String(systemSettings.minTradesForLeaderboard));
  }, [systemSettings]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return adminAuditLogs.filter((log) => {
      if (targetFilter !== 'all' && log.targetType !== targetFilter) return false;
      if (q) {
        const hay = `${log.action} ${log.targetType} ${log.targetId || ''} ${log.actorEmail || ''} ${log.details || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [adminAuditLogs, targetFilter, logSearch]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const riskW = Number(wRisk);
    const discW = Number(wDisc);
    const consW = Number(wCons);
    const profW = Number(wProf);
    const jourW = Number(wJour);
    const minT = Number(minTrades);

    if (
      ![riskW, discW, consW, profW, jourW, minT].every((n) => Number.isFinite(n) && n >= 0)
    ) {
      setSettingsError('All weights and minimum trade counts must be zero or positive numbers.');
      return;
    }

    setSavingSettings(true);
    setSettingsError(null);
    try {
      await adminSaveSystemSettings({
        id: 'default',
        programmeName: systemSettings.programmeName,
        challengeDefaultDays: systemSettings.challengeDefaultDays,
        weightRiskManagement: riskW,
        weightDiscipline: discW,
        weightConsistency: consW,
        weightProfitability: profW,
        weightJournalCompletion: jourW,
        requireMentorApproval: systemSettings.requireMentorApproval,
        minTradesForLeaderboard: minT,
        updatedBy: firebaseUser.uid,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: unknown) {
      setSettingsError(err instanceof Error ? err.message : 'Unable to save system settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Audit Logs & Administrative Settings
        </h1>
        <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 mt-1">
          Configure performance scoring weights and inspect immutable security & operational logs
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="lg:col-span-5 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 md:p-6 space-y-4 text-xs"
        >
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Leaderboard & Scoring Weights (%)
          </h2>
          {saved && (
            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              System settings updated.
            </div>
          )}
          {settingsError && (
            <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400">
              {settingsError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Risk Mgmt (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                required
                value={wRisk}
                onChange={(e) => setWRisk(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Discipline (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                required
                value={wDisc}
                onChange={(e) => setWDisc(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Consistency (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                required
                value={wCons}
                onChange={(e) => setWCons(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Profitability (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                required
                value={wProf}
                onChange={(e) => setWProf(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Journal Comp. (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                required
                value={wJour}
                onChange={(e) => setWJour(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Min Trades Rank
              </label>
              <input
                type="number"
                min="0"
                step="1"
                required
                value={minTrades}
                onChange={(e) => setMinTrades(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingSettings}
            className="w-full h-10 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-medium whitespace-nowrap transition-colors"
          >
            {savingSettings ? 'Saving Settings...' : 'Save Scoring Settings'}
          </button>
        </form>

        <div className="lg:col-span-7 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-4 sm:p-5 md:p-6 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Immutable Security & Action Audit Logs ({filteredLogs.length})
            </h2>
            <div className="w-full sm:w-auto flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
              <input
                type="search"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Filter action, actor, or details..."
                className="w-full sm:w-56 h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
              <select
                aria-label="Filter audit target type"
                value={targetFilter}
                onChange={(e) => setTargetFilter(e.target.value)}
                className="w-full sm:w-auto h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="all">All Targets</option>
                <option value="user">User & Roles</option>
                <option value="student">Student Profiles</option>
                <option value="trade">Trade Journal</option>
                <option value="riskPolicy">Risk Policy</option>
                <option value="systemSettings">System Settings</option>
              </select>
            </div>
          </div>
          {filteredLogs.length === 0 ? (
            <p className="text-zinc-500 py-6 text-center">No audit logs match the selected filter.</p>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70 max-h-[500px] overflow-y-auto pr-1">
              {filteredLogs.map((log) => (
                <div key={log.id} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">{log.action}</span>
                      <span className="text-[11px] font-mono text-zinc-400">
                        {log.targetType}
                        {log.targetId ? `:${log.targetId.slice(0, 14)}` : ''}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-zinc-400 whitespace-nowrap shrink-0">
                      {formatFirestoreDate(log.createdAt)}
                    </span>
                  </div>
                  {log.details && (
                    <p className="text-zinc-600 dark:text-zinc-300 break-words leading-relaxed">
                      {log.details}
                    </p>
                  )}
                  <div className="text-[11px] font-mono text-zinc-400">
                    Actor: {log.actorEmail || log.actorId}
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

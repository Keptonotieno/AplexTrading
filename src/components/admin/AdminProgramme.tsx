import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, FileSpreadsheet, Megaphone, Settings, Trophy } from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import { exportPerformanceReportPdf } from '../../lib/exporters';
import { formatFirestoreDate } from '../../lib/firestore-helpers';
import { computePortfolioMetrics } from '../../lib/forexCalculations';
import {
  adminPublishAnnouncement,
  adminReviewAssignment,
  adminSaveChallengeCycle,
  adminSaveLearningMaterial,
  adminSaveMentorReport,
  adminSaveSystemSettings,
} from '../../services/mentorshipService';
import type { AnnouncementItem, ChallengeCycle, LearningMaterial } from '../../types/domain';

export const AdminChallengesView: React.FC = () => {
  const { firebaseUser, challengeCycles, adminAllParticipants, riskPolicy } = useMentorship();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [durationDays, setDurationDays] = useState(30);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [targetGrowth, setTargetGrowth] = useState('');
  const [maxDd, setMaxDd] = useState(String(riskPolicy.maxDrawdownPercent));
  const [maxRisk, setMaxRisk] = useState(String(riskPolicy.maxRiskPerTradePercent));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMaxDd(String(riskPolicy.maxDrawdownPercent));
    setMaxRisk(String(riskPolicy.maxRiskPerTradePercent));
  }, [riskPolicy]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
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
    const startParsed = new Date(cyc.startDate);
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
          Launch recurring 30-day cycles, extend to 60 days, and preserve historical student records
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        <form
          onSubmit={handleCreate}
          className="lg:col-span-5 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-4 text-xs"
        >
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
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
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Start Date
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Duration (Days)
              </label>
              <select
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value={30}>30 Days (Default)</option>
                <option value={60}>60 Days</option>
                <option value={90}>90 Days</option>
              </select>
            </div>
            <div>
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
                className="w-full h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Max Drawdown %
              </label>
              <input
                type="number"
                required
                step="0.5"
                value={maxDd}
                onChange={(e) => setMaxDd(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div className="col-span-2">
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
            return (
              <div
                key={cyc.id}
                className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 space-y-3 text-xs"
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
                  <div className="flex items-center gap-2 shrink-0">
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
                <div className="border-t border-zinc-100 dark:border-zinc-800/70 pt-2.5 grid grid-cols-3 gap-3 font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  <div>Target: +{cyc.targetGrowthPercent}%</div>
                  <div>Max DD: {cyc.maxDrawdownPercent}%</div>
                  <div>Risk/Trade: {cyc.maxRiskPerTradePercent}%</div>
                </div>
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

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [type, setType] = useState<LearningMaterial['type']>('lesson');
  const [difficulty, setDifficulty] = useState<LearningMaterial['difficulty']>('foundation');
  const [duration, setDuration] = useState('');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [feedbackMap, setFeedbackMap] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [cmsError, setCmsError] = useState<string | null>(null);
  const [cmsNotice, setCmsNotice] = useState<string | null>(null);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !title.trim() || !summary.trim()) return;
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
    setSaving(true);
    setCmsError(null);
    setCmsNotice(null);
    try {
      await adminSaveLearningMaterial({
        title: title.trim(),
        category: category.trim(),
        type,
        durationMinutes: parsedDuration,
        difficulty,
        summary: summary.trim(),
        content: content.trim() || undefined,
        videoUrl: trimmedVideoUrl || undefined,
        published: true,
        orderIndex: learningMaterials.length + 1,
        actorId: firebaseUser.uid,
      });
      setTitle('');
      setCategory('');
      setDuration('');
      setSummary('');
      setContent('');
      setVideoUrl('');
      setCmsNotice('Learning module published.');
    } catch (err: unknown) {
      setCmsError(err instanceof Error ? err.message : 'Unable to publish learning module.');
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
          Publish lessons, video briefings, quizzes, and review student exercise submissions
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        <form
          onSubmit={handlePublish}
          className="lg:col-span-5 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-4 text-xs"
        >
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
            Publish Learning Material
          </h2>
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
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Category
              </label>
              <input
                type="text"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Risk Control"
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Format
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as LearningMaterial['type'])}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="lesson">Lesson</option>
                <option value="video">Video Resource</option>
                <option value="exercise">Practical Exercise</option>
                <option value="quiz">Quiz</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Difficulty
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as LearningMaterial['difficulty'])}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="foundation">Foundation</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>
            <div>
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
                className="w-full h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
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
          <button
            type="submit"
            disabled={saving}
            className="w-full h-10 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-medium whitespace-nowrap transition-colors"
          >
            {saving ? 'Publishing...' : 'Publish Module'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Published Curriculum ({learningMaterials.length})
            </h2>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
              {learningMaterials.map((m) => (
                <div key={m.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">{m.title}</span>
                    <span className="text-zinc-500 dark:text-zinc-400 ml-2 capitalize">
                      ({m.type} · {m.category})
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-zinc-400 whitespace-nowrap shrink-0">
                    {m.durationMinutes}m
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Student Exercise Submissions ({adminAllAssignments.length})
            </h2>
            {adminAllAssignments.length === 0 ? (
              <p className="text-zinc-500">No submissions received yet.</p>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {adminAllAssignments.map((sub) => (
                  <div key={sub.id} className="py-3 space-y-2">
                    <div className="flex justify-between gap-2 font-semibold">
                      <span className="text-zinc-900 dark:text-zinc-100">
                        {sub.studentName} · {sub.materialTitle}
                      </span>
                      <span className="capitalize text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                        {sub.status}
                      </span>
                    </div>
                    {sub.responseText && (
                      <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                        {sub.responseText}
                      </p>
                    )}
                    {sub.status === 'submitted' && firebaseUser && (
                      <div className="flex gap-2 pt-1">
                        <input
                          type="text"
                          value={feedbackMap[sub.id] || ''}
                          onChange={(e) =>
                            setFeedbackMap((prev) => ({ ...prev, [sub.id]: e.target.value }))
                          }
                          placeholder="Write mentor feedback..."
                          className="flex-1 h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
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
    if (!firebaseUser || !targetStudent || !targetMetrics || !recommendations.trim()) return;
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
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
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
                        const stuMetrics = computePortfolioMetrics({
                          trades: adminAllTrades.filter((t) => t.userId === rep.studentId),
                          accounts: adminAllAccounts.filter((a) => a.userId === rep.studentId),
                          transactions: adminAllTransactions.filter((tx) => tx.userId === rep.studentId),
                          violations: adminAllViolations.filter((v) => v.userId === rep.studentId),
                          assessments: adminAllPsychology.filter((a) => a.userId === rep.studentId),
                          settings: systemSettings,
                        });
                        exportPerformanceReportPdf({
                          studentName: rep.studentName,
                          periodLabel: rep.periodLabel,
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
    if (!firebaseUser || !title.trim() || !body.trim()) return;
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
          className="lg:col-span-5 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-4 text-xs"
        >
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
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
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AnnouncementItem['category'])}
                className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="community">Community</option>
                <option value="challenge">Challenge Milestone</option>
                <option value="education">Educational Update</option>
                <option value="session">Mentorship Session</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Session Date (Optional)
              </label>
              <input
                type="date"
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                className="w-full h-10 px-3 font-mono tabular-nums rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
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

        <div className="lg:col-span-7 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-3 text-xs">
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
          className="lg:col-span-5 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-4 text-xs"
        >
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Settings className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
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
          <div className="grid grid-cols-2 gap-3.5">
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

        <div className="lg:col-span-7 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Immutable Security & Action Audit Logs ({filteredLogs.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Filter action, actor, or details..."
                className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
              <select
                aria-label="Filter audit target type"
                value={targetFilter}
                onChange={(e) => setTargetFilter(e.target.value)}
                className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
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

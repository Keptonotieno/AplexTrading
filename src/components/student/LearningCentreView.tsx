import React, { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, ClipboardList, PlayCircle, Send } from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import {
  submitAssignmentOrQuiz,
  updateStudentProfile,
} from '../../services/mentorshipService';
import { sanitizeSafeHttpUrl } from '../../lib/firestore-helpers';
import type { LearningMaterial } from '../../types/domain';

export const LearningCentreView: React.FC = () => {
  const {
    firebaseUser,
    studentProfile,
    privateInfo,
    learningMaterials,
    myAssignments,
  } = useMentorship();

  const [selected, setSelected] = useState<LearningMaterial | null>(null);
  const [responseText, setResponseText] = useState('');
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeMaterial = selected || learningMaterials[0] || null;
  const completedIds = studentProfile?.completedLessonIds || [];

  const progressPercent = useMemo(() => {
    if (learningMaterials.length === 0) return 0;
    const done = learningMaterials.filter((m) => completedIds.includes(m.id)).length;
    return Math.round((done / learningMaterials.length) * 100);
  }, [learningMaterials, completedIds]);

  const markCompleted = async (materialId: string) => {
    if (!firebaseUser || !studentProfile) return;
    if (completedIds.includes(materialId)) return;
    setError(null);
    try {
      await updateStudentProfile({
        uid: firebaseUser.uid,
        fullName: studentProfile.fullName,
        experienceLevel: studentProfile.experienceLevel,
        preferredInstruments: studentProfile.preferredInstruments,
        brokerName: studentProfile.brokerName,
        publicLeaderboardOptIn: studentProfile.publicLeaderboardOptIn,
        phone: privateInfo?.phone,
        country: privateInfo?.country || 'Global',
        email: privateInfo?.email || firebaseUser.email || 'trader@example.com',
        completedLessonIds: [...completedIds, materialId],
      });
      setNotice('Lesson marked as completed.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to mark lesson as completed.');
    }
  };

  const handleAssignmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !studentProfile || !activeMaterial) return;
    setNotice(null);
    setError(null);

    if (activeMaterial.type === 'quiz' && activeMaterial.quizQuestions?.length) {
      const unanswered = activeMaterial.quizQuestions.some(
        (_q, idx) => quizAnswers[idx] === undefined
      );
      if (unanswered) {
        setError('Please select an answer for every quiz question before submitting.');
        return;
      }
    }

    setSubmitting(true);
    try {
      let quizScore: number | undefined;
      if (activeMaterial.type === 'quiz' && activeMaterial.quizQuestions?.length) {
        const correct = activeMaterial.quizQuestions.reduce(
          (acc, q, idx) => acc + (quizAnswers[idx] === q.correctIndex ? 1 : 0),
          0
        );
        quizScore = Math.round((correct / activeMaterial.quizQuestions.length) * 100);
      }

      await submitAssignmentOrQuiz({
        material: activeMaterial,
        userId: firebaseUser.uid,
        studentName: studentProfile.fullName,
        responseText: responseText.trim() || (quizScore !== undefined ? `Quiz Score: ${quizScore}%` : undefined),
        quizScore,
      });
      await markCompleted(activeMaterial.id);
      setResponseText('');
      setQuizAnswers({});
      setNotice(
        quizScore !== undefined
          ? `Quiz submitted! Score: ${quizScore}%`
          : 'Exercise submitted for mentor review.'
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to submit module exercise.');
    } finally {
      setSubmitting(false);
    }
  };

  const existingSubmission = activeMaterial
    ? myAssignments.find((a) => a.materialId === activeMaterial.id)
    : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Learning Centre
          </h1>
          <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 mt-1">
            Structured Forex curriculum, video briefings, quizzes, and mentor-reviewed exercises
          </p>
        </div>

        <div className="h-9 flex items-center gap-3 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 rounded-lg px-3.5 shrink-0">
          <span className="text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">Curriculum Progress</span>
          <div className="w-24 sm:w-28 h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
            <div className="h-full bg-blue-600" style={{ width: `${progressPercent}%` }} />
          </div>
          <span className="text-xs font-mono font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums whitespace-nowrap">
            {progressPercent}%
          </span>
        </div>
      </div>

      {learningMaterials.length === 0 ? (
        <div className="bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 rounded-xl p-12 text-center space-y-2.5">
          <BookOpen className="w-8 h-8 text-zinc-400 mx-auto" />
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
            No learning materials published yet
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Lessons, video sessions, and exercises published by your mentor will appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
          {/* Curriculum Sidebar */}
          <div className="lg:col-span-4 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 space-y-2">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 px-1 pb-1.5">
              Curriculum Modules ({learningMaterials.length})
            </h2>
            {learningMaterials.map((mat) => {
              const isDone = completedIds.includes(mat.id);
              const isCurrent = activeMaterial?.id === mat.id;
              return (
                <button
                  key={mat.id}
                  type="button"
                  onClick={() => {
                    setSelected(mat);
                    setNotice(null);
                    setError(null);
                    setQuizAnswers({});
                    setResponseText('');
                  }}
                  className={`w-full p-3.5 rounded-lg border text-left transition-colors ${
                    isCurrent
                      ? 'bg-zinc-100 border-blue-600/60 dark:bg-[#1B1F27] dark:border-blue-500/50'
                      : 'bg-white dark:bg-[#0B0D10] border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 leading-snug">
                      {mat.title}
                    </div>
                    {isDone && <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1.5 flex items-center gap-2">
                    <span className="capitalize">{mat.type}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{mat.durationMinutes} min</span>
                    <span>·</span>
                    <span className="capitalize">{mat.difficulty}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Material Detail */}
          {activeMaterial && (
            <div className="lg:col-span-8 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800/90 rounded-xl p-5 md:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-4">
                <div className="min-w-0">
                  <div className="text-xs text-blue-600 dark:text-blue-400 font-medium">
                    {activeMaterial.category} · <span className="capitalize">{activeMaterial.difficulty}</span> · {activeMaterial.durationMinutes} min
                  </div>
                  <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                    {activeMaterial.title}
                  </h2>
                </div>
                {!completedIds.includes(activeMaterial.id) && (
                  <button
                    type="button"
                    onClick={() => markCompleted(activeMaterial.id)}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap shrink-0 transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    Mark Completed
                  </button>
                )}
              </div>

              {notice && (
                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-600 dark:text-emerald-400">
                  {notice}
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400">
                  {error}
                </div>
              )}

              <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {activeMaterial.summary}
              </p>

              {(() => {
                const safeVideoUrl = sanitizeSafeHttpUrl(activeMaterial.videoUrl, 500);
                if (!safeVideoUrl) return null;
                return (
                  <div className="border-y border-zinc-200 dark:border-zinc-800 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-200">
                      <PlayCircle className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                      <span>Video Briefing Resource</span>
                    </div>
                    <a
                      href={safeVideoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      Open Video Resource →
                    </a>
                  </div>
                );
              })()}

              {activeMaterial.content && (
                <div className="prose prose-sm dark:prose-invert max-w-none text-xs md:text-sm text-zinc-700 dark:text-zinc-300 whitespace-pre-line leading-relaxed pt-3 border-t border-zinc-200 dark:border-zinc-800">
                  {activeMaterial.content}
                </div>
              )}

              {/* Interactive Quiz or Exercise Submission */}
              {(activeMaterial.type === 'quiz' || activeMaterial.type === 'exercise') && (
                <form
                  onSubmit={handleAssignmentSubmit}
                  className="border-t border-zinc-200 dark:border-zinc-800 pt-4 space-y-4"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    <ClipboardList className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                    {activeMaterial.type === 'quiz' ? 'Module Knowledge Check' : 'Practical Exercise Submission'}
                  </div>

                  {activeMaterial.type === 'quiz' && activeMaterial.quizQuestions?.length ? (
                    <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
                      {activeMaterial.quizQuestions.map((q, qIdx) => (
                        <div
                          key={qIdx}
                          className="py-3.5 first:pt-0 last:pb-0 space-y-2 text-xs"
                        >
                          <div className="font-medium text-zinc-900 dark:text-zinc-100">
                            {qIdx + 1}. {q.question}
                          </div>
                          <div className="space-y-1.5">
                            {q.options.map((opt, oIdx) => (
                              <label key={oIdx} className="flex items-start gap-2.5 cursor-pointer">
                                <input
                                  type="radio"
                                  name={`q_${qIdx}`}
                                  checked={quizAnswers[qIdx] === oIdx}
                                  onChange={() =>
                                    setQuizAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
                                  }
                                  className="mt-0.5 text-blue-600"
                                />
                                <span className="text-zinc-600 dark:text-zinc-300">{opt}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <textarea
                      rows={4}
                      required
                      value={responseText}
                      onChange={(e) => setResponseText(e.target.value)}
                      placeholder="Write your exercise analysis, trade markups, or reflections for mentor evaluation..."
                      className="w-full px-3 py-2 text-xs rounded-lg bg-zinc-50 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 h-10 px-4 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Send className="w-3.5 h-3.5 shrink-0" />
                    {submitting ? 'Submitting...' : 'Submit for Review'}
                  </button>
                </form>
              )}

              {existingSubmission && (
                <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4 text-xs space-y-1.5">
                  <div className="flex flex-wrap justify-between gap-2 font-semibold">
                    <span className="text-blue-600 dark:text-blue-400">
                      Your Submission · Status: <span className="capitalize">{existingSubmission.status}</span>
                    </span>
                    {existingSubmission.quizScore !== undefined && (
                      <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                        Score: {existingSubmission.quizScore}%
                      </span>
                    )}
                  </div>
                  {existingSubmission.responseText && (
                    <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                      {existingSubmission.responseText}
                    </p>
                  )}
                  {existingSubmission.mentorFeedback && (
                    <p className="text-emerald-600 dark:text-emerald-400 pt-1">
                      Mentor Feedback: {existingSubmission.mentorFeedback}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

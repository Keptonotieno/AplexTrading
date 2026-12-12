import React, { useState } from 'react';
import { AppShell, type AdminTab, type StudentTab } from './components/AppShell';
import { AuthPortal } from './components/AuthPortal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AdminWorkspace } from './components/admin/AdminWorkspace';
import { AnalyticsView } from './components/student/AnalyticsView';
import { ChallengesView } from './components/student/ChallengesView';
import { CommunityView } from './components/student/CommunityView';
import { LearningCentreView } from './components/student/LearningCentreView';
import { NotificationsView } from './components/student/NotificationsView';
import { PsychologyView } from './components/student/PsychologyView';
import { ReportsAndSettingsView } from './components/student/ReportsAndSettingsView';
import { RiskManagementView } from './components/student/RiskManagementView';
import { StudentOverview } from './components/student/StudentOverview';
import { TradeAnalysisView } from './components/student/TradeAnalysisView';
import { TradeModal, type TradeSetupDraft } from './components/student/TradeModal';
import { TradingJournal } from './components/student/TradingJournal';
import { MentorshipProvider, useMentorship } from './context/MentorshipContext';

function MentorshipAppContent() {
  const {
    authReady,
    loadingData,
    firebaseUser,
    userAccount,
    studentProfile,
    needsOnboarding,
    isVerifiedAdmin,
    workspaceMode,
    logout,
  } = useMentorship();
  const [studentTab, setStudentTab] = useState<StudentTab>('dashboard');
  const [adminTab, setAdminTab] = useState<AdminTab>('overview');
  const [quickTradeOpen, setQuickTradeOpen] = useState(false);
  const [tradeSetupDraft, setTradeSetupDraft] = useState<TradeSetupDraft | null>(null);

  const openBlankTradeModal = () => {
    setTradeSetupDraft(null);
    setQuickTradeOpen(true);
  };

  if (!authReady || (firebaseUser && firebaseUser.emailVerified && loadingData)) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#0A0B0D] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-blue-600 dark:border-blue-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Initializing Forex Mentorship workspace...
          </p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !firebaseUser.emailVerified || (needsOnboarding && workspaceMode !== 'admin')) {
    return <AuthPortal />;
  }

  const isSuspended =
    !isVerifiedAdmin &&
    (userAccount?.status === 'suspended' || studentProfile?.status === 'suspended');

  if (isSuspended) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#0A0B0D] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-7 space-y-4">
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            Workspace Access Suspended
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
            Your mentorship workspace for <span className="font-medium">{firebaseUser.email}</span> is currently suspended by an administrator. Contact your lead mentor if you believe this is an error.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full h-10 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 text-sm font-semibold transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const renderStudentView = () => {
    switch (studentTab) {
      case 'dashboard':
        return (
          <StudentOverview
            onNavigate={setStudentTab}
            onOpenNewTrade={openBlankTradeModal}
          />
        );
      case 'journal':
        return <TradingJournal />;
      case 'analytics':
        return <AnalyticsView />;
      case 'risk':
        return (
          <RiskManagementView
            onUseSetupInTrade={(setup) => {
              setTradeSetupDraft(setup);
              setQuickTradeOpen(true);
            }}
          />
        );
      case 'psychology':
        return <PsychologyView />;
      case 'analysis':
        return <TradeAnalysisView onNavigate={setStudentTab} />;
      case 'learning':
        return <LearningCentreView />;
      case 'challenges':
        return <ChallengesView />;
      case 'community':
        return <CommunityView />;
      case 'notifications':
        return <NotificationsView onNavigate={setStudentTab} />;
      case 'reports':
        return <ReportsAndSettingsView key="reports" initialTab="reports" />;
      case 'settings':
        return <ReportsAndSettingsView key="settings" initialTab="settings" />;
      default:
        return (
          <StudentOverview
            onNavigate={setStudentTab}
            onOpenNewTrade={openBlankTradeModal}
          />
        );
    }
  };

  return (
    <AppShell
      studentTab={studentTab}
      setStudentTab={setStudentTab}
      adminTab={adminTab}
      setAdminTab={setAdminTab}
      onOpenNewTrade={openBlankTradeModal}
    >
      {workspaceMode === 'admin' ? (
        <AdminWorkspace tab={adminTab} onNavigate={setAdminTab} />
      ) : (
        renderStudentView()
      )}

      <TradeModal
        open={quickTradeOpen}
        onClose={() => {
          setQuickTradeOpen(false);
          setTradeSetupDraft(null);
        }}
        initialSetup={tradeSetupDraft}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MentorshipProvider>
        <MentorshipAppContent />
      </MentorshipProvider>
    </ErrorBoundary>
  );
}

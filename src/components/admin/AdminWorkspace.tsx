import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';
import type { AdminTab } from '../AppShell';
import { AdminActivityView } from './AdminActivityView';
import {
  AdminOverview,
  AdminReviewsView,
  AdminRiskAndPsychView,
  AdminStudentsView,
} from './AdminOperations';
import {
  AdminAnnouncementsView,
  AdminAuditAndSettingsView,
  AdminChallengesView,
  AdminLearningCmsView,
  AdminReportsView,
} from './AdminProgramme';

export const AdminWorkspace: React.FC<{
  tab: AdminTab;
  onNavigate: (tab: AdminTab) => void;
}> = ({ tab, onNavigate }) => {
  const { isVerifiedAdmin, setWorkspaceMode } = useMentorship();

  if (!isVerifiedAdmin) {
    return (
      <div className="max-w-lg mx-auto my-12 bg-white dark:bg-[#13161B] border border-zinc-200 dark:border-red-500/30 rounded-xl p-6 space-y-4 text-center">
        <ShieldAlert className="w-8 h-8 text-red-600 dark:text-red-400 mx-auto" />
        <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
          Unauthorized Administrator Access Denied
        </h2>
        <p className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
          Only verified mentor accounts authorized in Firestore and Firebase Authentication may view administrative views.
        </p>
        <button
          type="button"
          onClick={() => setWorkspaceMode('student')}
          className="h-9 px-4 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap transition-colors"
        >
          Return to Student Dashboard
        </button>
      </div>
    );
  }

  switch (tab) {
    case 'overview':
      return <AdminOverview onNavigate={onNavigate} />;
    case 'activity':
      return <AdminActivityView />;
    case 'students':
      return <AdminStudentsView />;
    case 'reviews':
      return <AdminReviewsView />;
    case 'risk_psych':
      return <AdminRiskAndPsychView />;
    case 'challenges':
      return <AdminChallengesView />;
    case 'learning_cms':
      return <AdminLearningCmsView />;
    case 'reports':
      return <AdminReportsView />;
    case 'announcements':
      return <AdminAnnouncementsView />;
    case 'audit_settings':
      return <AdminAuditAndSettingsView />;
    default:
      return <AdminOverview onNavigate={onNavigate} />;
  }
};

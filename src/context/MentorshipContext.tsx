import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getRedirectResult, onIdTokenChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  auth,
  authPersistenceReady,
  db,
  handleFirestoreError,
  isAllowedAdminEmail,
  OperationType,
} from '../lib/firebase';
import { formatFirebaseAuthError, verifyAdminSession } from '../lib/authHelpers';
import {
  computePortfolioMetrics,
  DEFAULT_RISK_POLICY,
  DEFAULT_SYSTEM_SETTINGS,
  round2,
  type PortfolioMetrics,
} from '../lib/forexCalculations';
import {
  ensureAdminDefaults,
  syncAuthenticatedUserProfile,
  syncLeaderboardEntry,
} from '../services/mentorshipService';
import { toIsoString, truncateStr } from '../lib/firestore-helpers';
import type {
  AccountTransaction,
  AnnouncementItem,
  AssignmentSubmission,
  AuditLog,
  ChallengeCycle,
  ChallengeParticipant,
  DailyTradingSummary,
  LeaderboardEntry,
  LearningMaterial,
  MentorReview,
  MonthlyGoal,
  NotificationItem,
  PrivateUserInfo,
  PsychologyAssessment,
  RiskPolicy,
  RiskViolation,
  StudentProfile,
  SystemSettings,
  TradeEditLog,
  TradeRecord,
  TradeReview,
  TradeScreenshot,
  TradingAccount,
  UserAccount,
} from '../types/domain';

interface MentorshipContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  loadingData: boolean;
  needsOnboarding: boolean;
  authError: string | null;
  authHelpUrl: string | null;
  clearAuthError: () => void;
  reportAuthError: (message: string, helpUrl?: string | null) => void;
  isVerifiedAdmin: boolean;
  workspaceMode: 'student' | 'admin';
  setWorkspaceMode: (mode: 'student' | 'admin') => void;
  theme: 'dark' | 'light';
  toggleTheme: () => void;

  // Current user's records
  userAccount: UserAccount | null;
  privateInfo: PrivateUserInfo | null;
  studentProfile: StudentProfile | null;
  tradingAccounts: TradingAccount[];
  activeAccountId: string;
  setActiveAccountId: (id: string) => void;
  activeAccount: TradingAccount | null;
  transactions: AccountTransaction[];
  trades: TradeRecord[];
  tradeEditLogs: TradeEditLog[];
  screenshots: TradeScreenshot[];
  tradeReviews: TradeReview[];
  riskViolations: RiskViolation[];
  psychologyAssessments: PsychologyAssessment[];
  myChallenges: ChallengeParticipant[];
  myMentorReviews: MentorReview[];
  myAssignments: AssignmentSubmission[];
  dailySummaries: DailyTradingSummary[];
  monthlyGoals: MonthlyGoal[];
  notifications: NotificationItem[];
  unreadNotificationsCount: number;

  // Shared programme records
  riskPolicy: RiskPolicy;
  systemSettings: SystemSettings;
  challengeCycles: ChallengeCycle[];
  learningMaterials: LearningMaterial[];
  announcements: AnnouncementItem[];
  leaderboardEntries: LeaderboardEntry[];

  // Computed financial metrics for current student (for active account or all accounts)
  metrics: PortfolioMetrics;

  // Admin-only collections (populated only when isVerifiedAdmin && workspaceMode === 'admin')
  adminUsers: UserAccount[];
  adminProfiles: StudentProfile[];
  adminAllTrades: TradeRecord[];
  adminAllTradeEditLogs: TradeEditLog[];
  adminAllAccounts: TradingAccount[];
  adminAllTransactions: AccountTransaction[];
  adminAllScreenshots: TradeScreenshot[];
  adminAllTradeReviews: TradeReview[];
  adminAllViolations: RiskViolation[];
  adminAllPsychology: PsychologyAssessment[];
  adminAllParticipants: ChallengeParticipant[];
  adminAllAssignments: AssignmentSubmission[];
  adminAllMentorReviews: MentorReview[];
  adminAllDailySummaries: DailyTradingSummary[];
  adminAllMonthlyGoals: MonthlyGoal[];
  adminAuditLogs: AuditLog[];

  logout: () => Promise<void>;
}

const MentorshipContext = createContext<MentorshipContextValue | null>(null);

export function MentorshipProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authHelpUrl, setAuthHelpUrl] = useState<string | null>(null);
  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setAuthHelpUrl(null);
  }, []);
  const reportAuthError = useCallback((message: string, helpUrl: string | null = null) => {
    setAuthError(message);
    setAuthHelpUrl(helpUrl);
  }, []);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('fm_theme') : null;
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('fm_theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  // Student state
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [userAccountChecked, setUserAccountChecked] = useState(false);
  const [studentProfileChecked, setStudentProfileChecked] = useState(false);
  const [privateInfo, setPrivateInfo] = useState<PrivateUserInfo | null>(null);
  const [studentProfile, setStudentProfile] = useState<StudentProfile | null>(null);
  const [tradingAccounts, setTradingAccounts] = useState<TradingAccount[]>([]);
  const [activeAccountId, setActiveAccountId] = useState<string>('all');
  const [transactions, setTransactions] = useState<AccountTransaction[]>([]);
  const [trades, setTrades] = useState<TradeRecord[]>([]);
  const [tradeEditLogs, setTradeEditLogs] = useState<TradeEditLog[]>([]);
  const [screenshots, setScreenshots] = useState<TradeScreenshot[]>([]);
  const [tradeReviews, setTradeReviews] = useState<TradeReview[]>([]);
  const [riskViolations, setRiskViolations] = useState<RiskViolation[]>([]);
  const [psychologyAssessments, setPsychologyAssessments] = useState<PsychologyAssessment[]>([]);
  const [myChallenges, setMyChallenges] = useState<ChallengeParticipant[]>([]);
  const [myMentorReviews, setMyMentorReviews] = useState<MentorReview[]>([]);
  const [myAssignments, setMyAssignments] = useState<AssignmentSubmission[]>([]);
  const [dailySummaries, setDailySummaries] = useState<DailyTradingSummary[]>([]);
  const [monthlyGoals, setMonthlyGoals] = useState<MonthlyGoal[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Shared programme state
  const [riskPolicy, setRiskPolicy] = useState<RiskPolicy>({
    ...DEFAULT_RISK_POLICY,
    updatedBy: 'system',
  });
  const [systemSettings, setSystemSettings] = useState<SystemSettings>({
    ...DEFAULT_SYSTEM_SETTINGS,
    updatedBy: 'system',
  });
  const [challengeCycles, setChallengeCycles] = useState<ChallengeCycle[]>([]);
  const [learningMaterials, setLearningMaterials] = useState<LearningMaterial[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [leaderboardEntries, setLeaderboardEntries] = useState<LeaderboardEntry[]>([]);
  const [leaderboardChecked, setLeaderboardChecked] = useState(false);

  // Admin state
  const [adminUsers, setAdminUsers] = useState<UserAccount[]>([]);
  const [adminProfiles, setAdminProfiles] = useState<StudentProfile[]>([]);
  const [adminAllTrades, setAdminAllTrades] = useState<TradeRecord[]>([]);
  const [adminAllTradeEditLogs, setAdminAllTradeEditLogs] = useState<TradeEditLog[]>([]);
  const [adminAllAccounts, setAdminAllAccounts] = useState<TradingAccount[]>([]);
  const [adminAllTransactions, setAdminAllTransactions] = useState<AccountTransaction[]>([]);
  const [adminAllScreenshots, setAdminAllScreenshots] = useState<TradeScreenshot[]>([]);
  const [adminAllTradeReviews, setAdminAllTradeReviews] = useState<TradeReview[]>([]);
  const [adminAllViolations, setAdminAllViolations] = useState<RiskViolation[]>([]);
  const [adminAllPsychology, setAdminAllPsychology] = useState<PsychologyAssessment[]>([]);
  const [adminAllParticipants, setAdminAllParticipants] = useState<ChallengeParticipant[]>([]);
  const [adminAllAssignments, setAdminAllAssignments] = useState<AssignmentSubmission[]>([]);
  const [adminAllMentorReviews, setAdminAllMentorReviews] = useState<MentorReview[]>([]);
  const [adminAllDailySummaries, setAdminAllDailySummaries] = useState<DailyTradingSummary[]>([]);
  const [adminAllMonthlyGoals, setAdminAllMonthlyGoals] = useState<MonthlyGoal[]>([]);
  const [adminAuditLogs, setAdminAuditLogs] = useState<AuditLog[]>([]);
  const autoRoutedAdminUidRef = useRef<string | null>(null);
  const syncedProfileUidRef = useRef<string | null>(null);
  const lastLeaderboardSigRef = useRef<string | null>(null);

  // Complete any pending signInWithRedirect fallback cleanly and check admin portal claim
  useEffect(() => {
    let active = true;
    authPersistenceReady
      .then(() => getRedirectResult(auth))
      .then(async (cred) => {
        if (!active || !cred?.user) return;
        const requestedAdmin =
          typeof window !== 'undefined' && sessionStorage.getItem('fm_requested_admin') === '1';
        if (requestedAdmin) {
          const authorized = await verifyAdminSession(cred.user);
          if (!authorized) {
            sessionStorage.removeItem('fm_requested_admin');
            await signOut(auth);
            if (active) {
              setAuthError(
                'Access Denied: Only authorized Mentor / Administrator accounts can access the Admin Portal.'
              );
            }
          }
        }
      })
      .catch((err) => {
        if (typeof window !== 'undefined') sessionStorage.removeItem('fm_requested_admin');
        if (active) {
          const formatted = formatFirebaseAuthError(err, 'google');
          setAuthError(formatted.message);
          setAuthHelpUrl(formatted.helpUrl || null);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const [authRevision, setAuthRevision] = useState(0);

  // Auth & ID token listener (updates immediately when emailVerified flips after verification)
  useEffect(() => {
    const unsub = onIdTokenChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthRevision((v) => v + 1);
      setAuthReady(true);
      if (!user) {
        setUserAccount(null);
        setPrivateInfo(null);
        setStudentProfile(null);
        setTradingAccounts([]);
        setActiveAccountId('all');
        setTrades([]);
        setTradeEditLogs([]);
        setTransactions([]);
        setScreenshots([]);
        setTradeReviews([]);
        setRiskViolations([]);
        setPsychologyAssessments([]);
        setMyChallenges([]);
        setMyMentorReviews([]);
        setMyAssignments([]);
        setDailySummaries([]);
        setMonthlyGoals([]);
        setNotifications([]);
        setAdminUsers([]);
        setAdminProfiles([]);
        setAdminAllTrades([]);
        setAdminAllTradeEditLogs([]);
        setAdminAllAccounts([]);
        setAdminAllTransactions([]);
        setAdminAllScreenshots([]);
        setAdminAllTradeReviews([]);
        setAdminAllViolations([]);
        setAdminAllPsychology([]);
        setAdminAllParticipants([]);
        setAdminAllAssignments([]);
        setAdminAllMentorReviews([]);
        setAdminAllDailySummaries([]);
        setAdminAllMonthlyGoals([]);
        setAdminAuditLogs([]);
        setWorkspaceModeState('student');
        autoRoutedAdminUidRef.current = null;
        syncedProfileUidRef.current = null;
        lastLeaderboardSigRef.current = null;
        setLeaderboardChecked(false);
        setUserAccountChecked(true);
        setStudentProfileChecked(true);
        setLoadingData(false);
      } else if (!user.emailVerified) {
        lastLeaderboardSigRef.current = null;
        setLeaderboardChecked(false);
        setUserAccountChecked(false);
        setStudentProfileChecked(false);
        setLoadingData(false);
      } else {
        lastLeaderboardSigRef.current = null;
        setLeaderboardChecked(false);
        setUserAccountChecked(false);
        setStudentProfileChecked(false);
        setLoadingData(true);
      }
    });
    return () => unsub();
  }, []);

  const [workspaceModeState, setWorkspaceModeState] = useState<'student' | 'admin'>('student');

  const isVerifiedAdmin = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      isAllowedAdminEmail(firebaseUser.email)
  );

  const setWorkspaceMode = useCallback(
    (mode: 'student' | 'admin') => {
      if (mode === 'admin' && !isVerifiedAdmin) {
        setWorkspaceModeState('student');
        return;
      }
      setWorkspaceModeState(mode);
    },
    [isVerifiedAdmin]
  );

  const workspaceMode: 'student' | 'admin' = isVerifiedAdmin ? workspaceModeState : 'student';

  // Sync authenticated Google / verified user profile once per active session
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) return;
    if (syncedProfileUidRef.current === firebaseUser.uid) return;
    syncedProfileUidRef.current = firebaseUser.uid;
    syncAuthenticatedUserProfile(firebaseUser).catch((err) => {
      console.warn('Authenticated profile sync warning:', err instanceof Error ? err.message : err);
    });
  }, [authReady, firebaseUser, authRevision]);

  // Automatically detect when an unverified email user verifies their email in another tab or reloads
  useEffect(() => {
    if (!authReady || !firebaseUser || firebaseUser.emailVerified) return;
    let active = true;
    let checking = false;

    const checkVerification = async () => {
      if (!active || checking || !auth.currentUser || auth.currentUser.emailVerified) return;
      checking = true;
      try {
        await auth.currentUser.reload();
        if (active && auth.currentUser?.emailVerified) {
          await auth.currentUser.getIdToken(true);
        }
      } catch {
        // Ignore transient network errors during background verification checks
      } finally {
        checking = false;
      }
    };

    const onFocus = () => {
      void checkVerification();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkVerification();
      }
    };

    void checkVerification();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    const interval = window.setInterval(checkVerification, 5000);

    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(interval);
    };
  }, [authReady, firebaseUser?.uid, firebaseUser?.emailVerified]);

  // Bootstrap admin defaults when verified admin signs in, and auto-enter Admin Console on verified admin sign-in
  useEffect(() => {
    if (
      authReady &&
      firebaseUser &&
      firebaseUser.emailVerified &&
      firebaseUser.email &&
      isAllowedAdminEmail(firebaseUser.email)
    ) {
      ensureAdminDefaults(
        firebaseUser.uid,
        firebaseUser.email,
        firebaseUser.displayName || 'Lead Mentor'
      ).catch(() => {});
    }
  }, [authReady, firebaseUser, authRevision]);

  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const requestedAdmin =
      typeof window !== 'undefined' && sessionStorage.getItem('fm_requested_admin') === '1';

    if (isVerifiedAdmin) {
      if (requestedAdmin) {
        sessionStorage.removeItem('fm_requested_admin');
        autoRoutedAdminUidRef.current = firebaseUser.uid;
        setWorkspaceModeState('admin');
      } else if (
        autoRoutedAdminUidRef.current !== firebaseUser.uid &&
        (isAllowedAdminEmail(firebaseUser.email) || (userAccountChecked && !userAccount))
      ) {
        autoRoutedAdminUidRef.current = firebaseUser.uid;
        setWorkspaceModeState('admin');
      }
    } else if (requestedAdmin && userAccountChecked) {
      sessionStorage.removeItem('fm_requested_admin');
      setWorkspaceModeState('student');
    }
  }, [authReady, firebaseUser, isVerifiedAdmin, userAccountChecked, userAccount]);

  // Core user & student listeners (attached only when authReady && firebaseUser && emailVerified)
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) return;

    const uid = firebaseUser.uid;
    const unsubs: Array<() => void> = [];
    let resolvedUserDoc = false;
    let resolvedStudentDoc = false;
    const finishInitialLoad = () => {
      if (resolvedUserDoc && resolvedStudentDoc) {
        setLoadingData(false);
      }
    };

    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          setUserAccount(snap.exists() ? (snap.data() as UserAccount) : null);
          setUserAccountChecked(true);
          resolvedUserDoc = true;
          finishInitialLoad();
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid, 'private', 'info'),
        (snap) => setPrivateInfo(snap.exists() ? (snap.data() as PrivateUserInfo) : null),
        (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/private/info`)
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'studentProfiles', uid),
        (snap) => {
          setStudentProfile(snap.exists() ? (snap.data() as StudentProfile) : null);
          setStudentProfileChecked(true);
          resolvedStudentDoc = true;
          finishInitialLoad();
        },
        (err) => handleFirestoreError(err, OperationType.GET, `studentProfiles/${uid}`)
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'tradingAccounts'), where('userId', '==', uid), limit(50)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as TradingAccount);
          setTradingAccounts(list);
          setActiveAccountId((prev) => {
            if (prev === 'all' && list.length > 0) return 'all';
            if (prev !== 'all' && !list.some((a) => a.id === prev)) return 'all';
            return prev;
          });
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'tradingAccounts')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'accountTransactions'), where('userId', '==', uid), limit(500)),
        (snap) => setTransactions(snap.docs.map((d) => d.data() as AccountTransaction)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'accountTransactions')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'trades'), where('userId', '==', uid), limit(1000)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as TradeRecord);
          list.sort((a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime());
          setTrades(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'trades')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'tradeEditLogs'), where('userId', '==', uid), limit(500)),
        (snap) => setTradeEditLogs(snap.docs.map((d) => d.data() as TradeEditLog)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'tradeEditLogs')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'tradeScreenshots'), where('userId', '==', uid), limit(500)),
        (snap) => setScreenshots(snap.docs.map((d) => d.data() as TradeScreenshot)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'tradeScreenshots')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'tradeReviews'), where('studentId', '==', uid), limit(500)),
        (snap) => setTradeReviews(snap.docs.map((d) => d.data() as TradeReview)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'tradeReviews')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'riskViolations'), where('userId', '==', uid), limit(500)),
        (snap) => setRiskViolations(snap.docs.map((d) => d.data() as RiskViolation)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'riskViolations')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'psychologyAssessments'), where('userId', '==', uid), limit(500)),
        (snap) => setPsychologyAssessments(snap.docs.map((d) => d.data() as PsychologyAssessment)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'psychologyAssessments')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'challengeParticipants'), where('userId', '==', uid), limit(100)),
        (snap) => setMyChallenges(snap.docs.map((d) => d.data() as ChallengeParticipant)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'challengeParticipants')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'mentorReviews'), where('studentId', '==', uid), limit(200)),
        (snap) => setMyMentorReviews(snap.docs.map((d) => d.data() as MentorReview)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'mentorReviews')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'assignments'), where('userId', '==', uid), limit(200)),
        (snap) => setMyAssignments(snap.docs.map((d) => d.data() as AssignmentSubmission)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'assignments')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'dailySummaries'), where('userId', '==', uid), limit(500)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as DailyTradingSummary);
          list.sort((a, b) => {
            const dateDiff = b.summaryDate.localeCompare(a.summaryDate);
            if (dateDiff !== 0) return dateDiff;
            return toIsoString(b.createdAt).localeCompare(toIsoString(a.createdAt));
          });
          setDailySummaries(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'dailySummaries')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'monthlyGoals'), where('userId', '==', uid), limit(100)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as MonthlyGoal);
          list.sort((a, b) => {
            const monthDiff = b.monthKey.localeCompare(a.monthKey);
            if (monthDiff !== 0) return monthDiff;
            return toIsoString(b.updatedAt).localeCompare(toIsoString(a.updatedAt));
          });
          setMonthlyGoals(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'monthlyGoals')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('recipientId', '==', uid), limit(200)),
        (snap) => setNotifications(snap.docs.map((d) => d.data() as NotificationItem)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    // Shared programme collections
    unsubs.push(
      onSnapshot(
        doc(db, 'riskPolicies', 'default'),
        (snap) => {
          if (snap.exists()) setRiskPolicy(snap.data() as RiskPolicy);
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'riskPolicies/default')
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'systemSettings', 'default'),
        (snap) => {
          if (snap.exists()) setSystemSettings(snap.data() as SystemSettings);
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'systemSettings/default')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'challengeCycles'), orderBy('startDate', 'desc'), limit(50)),
        (snap) => setChallengeCycles(snap.docs.map((d) => d.data() as ChallengeCycle)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'challengeCycles')
      )
    );

    unsubs.push(
      onSnapshot(
        isVerifiedAdmin
          ? query(collection(db, 'learningMaterials'), limit(200))
          : query(collection(db, 'learningMaterials'), where('published', '==', true), limit(200)),
        (snap) => {
          const mats = snap.docs.map((d) => d.data() as LearningMaterial);
          mats.sort((a, b) => a.orderIndex - b.orderIndex);
          setLearningMaterials(mats);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'learningMaterials')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'announcements'), limit(100)),
        (snap) => setAnnouncements(snap.docs.map((d) => d.data() as AnnouncementItem)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'announcements')
      )
    );

    unsubs.push(
      onSnapshot(
        isVerifiedAdmin
          ? query(collection(db, 'leaderboardEntries'), limit(300))
          : query(collection(db, 'leaderboardEntries'), where('optedIn', '==', true), limit(300)),
        (snap) => {
          setLeaderboardEntries(snap.docs.map((d) => d.data() as LeaderboardEntry));
          setLeaderboardChecked(true);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'leaderboardEntries')
      )
    );

    return () => {
      setLeaderboardChecked(false);
      lastLeaderboardSigRef.current = null;
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser?.uid, firebaseUser?.emailVerified, isVerifiedAdmin, authRevision]);

  // Admin-only collection listeners (strictly guarded by isVerifiedAdmin && workspaceMode === 'admin')
  useEffect(() => {
    if (!authReady || !firebaseUser || !isVerifiedAdmin || workspaceMode !== 'admin') {
      setAdminUsers([]);
      setAdminProfiles([]);
      setAdminAllTrades([]);
      setAdminAllTradeEditLogs([]);
      setAdminAllAccounts([]);
      setAdminAllTransactions([]);
      setAdminAllScreenshots([]);
      setAdminAllTradeReviews([]);
      setAdminAllViolations([]);
      setAdminAllPsychology([]);
      setAdminAllParticipants([]);
      setAdminAllAssignments([]);
      setAdminAllMentorReviews([]);
      setAdminAllDailySummaries([]);
      setAdminAllMonthlyGoals([]);
      setAdminAuditLogs([]);
      return;
    }

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'users'), limit(500)),
        (snap) => setAdminUsers(snap.docs.map((d) => d.data() as UserAccount)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'studentProfiles'), limit(500)),
        (snap) => setAdminProfiles(snap.docs.map((d) => d.data() as StudentProfile)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'studentProfiles')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'trades'), limit(1500)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as TradeRecord);
          list.sort((a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime());
          setAdminAllTrades(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'trades')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'tradeEditLogs'), limit(1000)),
        (snap) => setAdminAllTradeEditLogs(snap.docs.map((d) => d.data() as TradeEditLog)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'tradeEditLogs')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'tradingAccounts'), limit(500)),
        (snap) => setAdminAllAccounts(snap.docs.map((d) => d.data() as TradingAccount)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'tradingAccounts')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'accountTransactions'), limit(1000)),
        (snap) => setAdminAllTransactions(snap.docs.map((d) => d.data() as AccountTransaction)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'accountTransactions')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'tradeScreenshots'), limit(1000)),
        (snap) => setAdminAllScreenshots(snap.docs.map((d) => d.data() as TradeScreenshot)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'tradeScreenshots')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'tradeReviews'), limit(1000)),
        (snap) => setAdminAllTradeReviews(snap.docs.map((d) => d.data() as TradeReview)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'tradeReviews')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'riskViolations'), limit(1000)),
        (snap) => setAdminAllViolations(snap.docs.map((d) => d.data() as RiskViolation)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'riskViolations')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'psychologyAssessments'), limit(1000)),
        (snap) => setAdminAllPsychology(snap.docs.map((d) => d.data() as PsychologyAssessment)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'psychologyAssessments')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'challengeParticipants'), limit(500)),
        (snap) => setAdminAllParticipants(snap.docs.map((d) => d.data() as ChallengeParticipant)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'challengeParticipants')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'assignments'), limit(500)),
        (snap) => setAdminAllAssignments(snap.docs.map((d) => d.data() as AssignmentSubmission)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'assignments')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'mentorReviews'), limit(500)),
        (snap) => setAdminAllMentorReviews(snap.docs.map((d) => d.data() as MentorReview)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'mentorReviews')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'dailySummaries'), limit(1000)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as DailyTradingSummary);
          list.sort((a, b) => b.summaryDate.localeCompare(a.summaryDate));
          setAdminAllDailySummaries(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'dailySummaries')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'monthlyGoals'), limit(500)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as MonthlyGoal);
          list.sort((a, b) => b.monthKey.localeCompare(a.monthKey));
          setAdminAllMonthlyGoals(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'monthlyGoals')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'auditLogs'), limit(500)),
        (snap) => {
          const logs = snap.docs.map((d) => d.data() as AuditLog);
          logs.sort((a, b) => toIsoString(b.createdAt).localeCompare(toIsoString(a.createdAt)));
          setAdminAuditLogs(logs);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser, isVerifiedAdmin, workspaceMode]);

  const activeAccount = useMemo(() => {
    if (tradingAccounts.length === 0) return null;
    if (activeAccountId === 'all') {
      return tradingAccounts.find((a) => a.isDefault) || tradingAccounts[0];
    }
    return tradingAccounts.find((a) => a.id === activeAccountId) || tradingAccounts[0];
  }, [tradingAccounts, activeAccountId]);

  const filteredTrades = useMemo(
    () =>
      activeAccountId === 'all'
        ? trades
        : trades.filter((t) => t.accountId === activeAccountId),
    [trades, activeAccountId]
  );

  const filteredAccounts = useMemo(
    () =>
      activeAccountId === 'all'
        ? tradingAccounts
        : tradingAccounts.filter((a) => a.id === activeAccountId),
    [tradingAccounts, activeAccountId]
  );

  const filteredTransactions = useMemo(
    () =>
      activeAccountId === 'all'
        ? transactions
        : transactions.filter((tx) => tx.accountId === activeAccountId),
    [transactions, activeAccountId]
  );

  const metrics = useMemo(
    () =>
      computePortfolioMetrics({
        trades: filteredTrades,
        accounts: filteredAccounts,
        transactions: filteredTransactions,
        violations: riskViolations,
        assessments: psychologyAssessments,
        settings: systemSettings,
      }),
    [filteredTrades, filteredAccounts, filteredTransactions, riskViolations, psychologyAssessments, systemSettings]
  );

  // Sync student leaderboard metrics automatically when opted-in and profile exists
  const globalMetrics = useMemo(
    () =>
      computePortfolioMetrics({
        trades,
        accounts: tradingAccounts,
        transactions,
        violations: riskViolations,
        assessments: psychologyAssessments,
        settings: systemSettings,
      }),
    [trades, tradingAccounts, transactions, riskViolations, psychologyAssessments, systemSettings]
  );

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !studentProfile || !leaderboardChecked) return;
    if (userAccount?.status === 'suspended' || studentProfile.status === 'suspended') return;

    const existing = leaderboardEntries.find((e) => e.userId === firebaseUser.uid);
    const optedIn = Boolean(studentProfile.publicLeaderboardOptIn);

    if (!optedIn) {
      if (!existing || existing.optedIn === false) {
        lastLeaderboardSigRef.current = null;
        return;
      }
    }

    const normalizedAlias = truncateStr(studentProfile.fullName, 80) || 'Trader';
    const normalizedDelta = round2(globalMetrics.avgRMultiple ?? 0);
    const sigPayload = {
      userId: firebaseUser.uid,
      displayAlias: normalizedAlias,
      growthPercent: globalMetrics.accountGrowthPercent,
      winRate: globalMetrics.winRate,
      consistencyScore: globalMetrics.scores.consistency,
      riskScore: globalMetrics.scores.riskManagement,
      disciplineScore: globalMetrics.scores.discipline,
      overallScore: globalMetrics.scores.overall,
      improvementDelta: normalizedDelta,
      eligibleTradesCount: globalMetrics.closedTradesCount,
      optedIn,
    };
    const sig = JSON.stringify(sigPayload);

    if (
      existing &&
      existing.optedIn === optedIn &&
      existing.displayAlias === normalizedAlias &&
      existing.growthPercent === sigPayload.growthPercent &&
      existing.winRate === sigPayload.winRate &&
      existing.consistencyScore === sigPayload.consistencyScore &&
      existing.riskScore === sigPayload.riskScore &&
      existing.disciplineScore === sigPayload.disciplineScore &&
      existing.overallScore === sigPayload.overallScore &&
      existing.improvementDelta === sigPayload.improvementDelta &&
      existing.eligibleTradesCount === sigPayload.eligibleTradesCount
    ) {
      lastLeaderboardSigRef.current = sig;
      return;
    }

    if (lastLeaderboardSigRef.current === sig) return;
    lastLeaderboardSigRef.current = sig;

    syncLeaderboardEntry({
      userId: firebaseUser.uid,
      displayAlias: studentProfile.fullName,
      optedIn,
      metrics: globalMetrics,
    }).catch(() => {
      if (lastLeaderboardSigRef.current === sig) {
        lastLeaderboardSigRef.current = null;
      }
    });
  }, [
    firebaseUser,
    leaderboardChecked,
    leaderboardEntries,
    userAccount?.status,
    studentProfile?.fullName,
    studentProfile?.status,
    studentProfile?.publicLeaderboardOptIn,
    globalMetrics.accountGrowthPercent,
    globalMetrics.winRate,
    globalMetrics.scores.consistency,
    globalMetrics.scores.riskManagement,
    globalMetrics.scores.discipline,
    globalMetrics.scores.overall,
    globalMetrics.avgRMultiple,
    globalMetrics.closedTradesCount,
  ]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const needsOnboarding = Boolean(
    authReady &&
      firebaseUser &&
      firebaseUser.emailVerified &&
      userAccountChecked &&
      studentProfileChecked &&
      !studentProfile
  );

  const logout = async () => {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('fm_requested_admin');
    }
    syncedProfileUidRef.current = null;
    autoRoutedAdminUidRef.current = null;
    clearAuthError();
    await signOut(auth);
  };

  return (
    <MentorshipContext.Provider
      value={{
        firebaseUser,
        authReady,
        loadingData,
        needsOnboarding,
        authError,
        authHelpUrl,
        clearAuthError,
        reportAuthError,
        isVerifiedAdmin,
        workspaceMode,
        setWorkspaceMode,
        theme,
        toggleTheme,
        userAccount,
        privateInfo,
        studentProfile,
        tradingAccounts,
        activeAccountId,
        setActiveAccountId,
        activeAccount,
        transactions,
        trades,
        tradeEditLogs,
        screenshots,
        tradeReviews,
        riskViolations,
        psychologyAssessments,
        myChallenges,
        myMentorReviews,
        myAssignments,
        dailySummaries,
        monthlyGoals,
        notifications,
        unreadNotificationsCount,
        riskPolicy,
        systemSettings,
        challengeCycles,
        learningMaterials,
        announcements,
        leaderboardEntries,
        metrics,
        adminUsers,
        adminProfiles,
        adminAllTrades,
        adminAllTradeEditLogs,
        adminAllAccounts,
        adminAllTransactions,
        adminAllScreenshots,
        adminAllTradeReviews,
        adminAllViolations,
        adminAllPsychology,
        adminAllParticipants,
        adminAllAssignments,
        adminAllMentorReviews,
        adminAllDailySummaries,
        adminAllMonthlyGoals,
        adminAuditLogs,
        logout,
      }}
    >
      {children}
    </MentorshipContext.Provider>
  );
}

export function useMentorship() {
  const ctx = useContext(MentorshipContext);
  if (!ctx) {
    throw new Error('useMentorship must be used inside MentorshipProvider');
  }
  return ctx;
}

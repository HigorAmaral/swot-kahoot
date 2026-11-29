import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { Team, DisputeMode, GameStage, Participant, RoundLog, Question, UserAccount, SavedQuiz } from './types';
import { questionsData } from './data/questions';
import { sound } from './utils/sound';
import { dbService, getSessionId, setSessionId, generateRoomPin } from './services/db';

import { HostHeader } from './components/HostHeader';
import { IntroSetupView } from './components/IntroSetupView';
import { QuestionIntroBanner } from './components/QuestionIntroBanner';
import { QuestionPlayView } from './components/QuestionPlayView';
import { LoginView } from './components/LoginView';
import { RightKahootsSidebar } from './components/RightKahootsSidebar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { AlertToast } from './components/AlertToast';
import { ConfirmModal } from './components/ConfirmModal';
import type { RoomSettings } from './components/RoomConfigModal';
import { showAlert } from './utils/toast';
import { shuffleQuestionsAndOptions } from './utils/quizShuffle';
import { calculateRoundScore, type ScoreBreakdown } from './utils/scoring';

const VerdictView = lazy(() => import('./components/VerdictView').then(m => ({ default: m.VerdictView })));
const ScoreboardView = lazy(() => import('./components/ScoreboardView').then(m => ({ default: m.ScoreboardView })));
const PodiumView = lazy(() => import('./components/PodiumView').then(m => ({ default: m.PodiumView })));
const SpinningTopDispute = lazy(() => import('./components/SpinningTopDispute').then(m => ({ default: m.SpinningTopDispute })));
const BuzzerDispute = lazy(() => import('./components/BuzzerDispute').then(m => ({ default: m.BuzzerDispute })));
const TargetDispute = lazy(() => import('./components/TargetDispute').then(m => ({ default: m.TargetDispute })));
const AdminDashboard = lazy(() => import('./components/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const AdminAuthModal = lazy(() => import('./components/AdminAuthModal').then(m => ({ default: m.AdminAuthModal })));
const KahootCreatorModal = lazy(() => import('./components/KahootCreatorModal').then(m => ({ default: m.KahootCreatorModal })));
const MyQuizzesModal = lazy(() => import('./components/MyQuizzesModal').then(m => ({ default: m.MyQuizzesModal })));
const ProfileModal = lazy(() => import('./components/ProfileModal').then(m => ({ default: m.ProfileModal })));
const QuizAdminModal = lazy(() => import('./components/QuizAdminModal').then(m => ({ default: m.QuizAdminModal })));
const CommunityModal = lazy(() => import('./components/CommunityModal').then(m => ({ default: m.CommunityModal })));
const DynamicGuideModal = lazy(() => import('./components/DynamicGuideModal').then(m => ({ default: m.DynamicGuideModal })));
const RoomConfigModal = lazy(() => import('./components/RoomConfigModal').then(m => ({ default: m.RoomConfigModal })));
const PlayerRemoteModal = lazy(() => import('./components/PlayerRemoteModal').then(m => ({ default: m.PlayerRemoteModal })));

const initialTeams: Team[] = [
  {
    id: 1,
    name: "Grupo 1 - Forças Tech",
    color: "#E21B3C",
    bgClass: "bg-kahoot-red",
    borderClass: "border-kahoot-red",
    textClass: "text-kahoot-red",
    glowClass: "shadow-neon-red",
    points: 0,
    candies: 0,
    chocolates: 0,
    answersCorrect: 0,
    answersWrong: 0,
    participants: [],
  },
  {
    id: 2,
    name: "Grupo 2 - Inovadores Cloud",
    color: "#1368CE",
    bgClass: "bg-kahoot-blue",
    borderClass: "border-kahoot-blue",
    textClass: "text-kahoot-blue",
    glowClass: "shadow-neon-blue",
    points: 0,
    candies: 0,
    chocolates: 0,
    answersCorrect: 0,
    answersWrong: 0,
    participants: [],
  },
  {
    id: 3,
    name: "Grupo 3 - Estrategistas Ágeis",
    color: "#D89E00",
    bgClass: "bg-kahoot-yellow",
    borderClass: "border-kahoot-yellow",
    textClass: "text-kahoot-yellow",
    glowClass: "shadow-neon-yellow",
    points: 0,
    candies: 0,
    chocolates: 0,
    answersCorrect: 0,
    answersWrong: 0,
    participants: [],
  },
  {
    id: 4,
    name: "Grupo 4 - Guardiões Cyber",
    color: "#26890C",
    bgClass: "bg-kahoot-green",
    borderClass: "border-kahoot-green",
    textClass: "text-kahoot-green",
    glowClass: "shadow-neon-green",
    points: 0,
    candies: 0,
    chocolates: 0,
    answersCorrect: 0,
    answersWrong: 0,
    participants: [],
  },
];

export function App() {
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() => {
    try {
      const saved = localStorage.getItem('fabrica_user') || sessionStorage.getItem('fabrica_user');
      if (saved) return JSON.parse(saved);
    } catch {}
    return null;
  });

  const isAdmin = Boolean(
    currentUser &&
      (currentUser.username.trim().toLowerCase() === 'higoramaral' ||
        currentUser.email?.trim().toLowerCase() === 'amarahigor@gmail.com')
  );

  const [managingQuiz, setManagingQuiz] = useState<SavedQuiz | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const syncTeamsTimerRef = useRef<number | null>(null);
  const isSyncingRef = useRef<boolean>(false);
  const joiningParticipantsRef = useRef<Set<string>>(new Set());
  const lastSyncedTeamsJsonRef = useRef<string>('');
  const lastSyncedLogsCountRef = useRef<number>(0);
  const lastReportedRunRef = useRef<string>('');

  const [pendingQuizCode, setPendingQuizCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    return params.get('quiz');
  });

  const [activeQuizInfo, setActiveQuizInfo] = useState<{ title: string; shareCode?: string; ownerUsername?: string } | null>(null);
  const [quizzesRefreshKey, setQuizzesRefreshKey] = useState<number>(0);
  const [sessionId, setSessionIdState] = useState<string>(getSessionId());
  const [roomHost, setRoomHost] = useState<{ username: string; displayName: string } | null>(null);
  const [teams, setTeams] = useState<Team[]>(() => {
    try {
      const cached = localStorage.getItem('swot_local_teams');
      if (cached) return JSON.parse(cached);
    } catch {}
    return initialTeams;
  });

  const [stage, setStage] = useState<GameStage>('intro');
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [disputeMode, setDisputeMode] = useState<DisputeMode>('direto');
  const [gameMode, setGameMode] = useState<'turno' | 'todos'>('turno');
  const [participationMode, setParticipationMode] = useState<'equipes' | 'individual'>('equipes');
  const [questionDuration, setQuestionDuration] = useState<number>(30);
  const [pointsPerCorrect, setPointsPerCorrect] = useState<number>(1000);

  const isRoomHost = Boolean(
    isAdmin ||
      !roomHost?.username ||
      (currentUser && roomHost.username.trim().toLowerCase() === currentUser.username.trim().toLowerCase())
  );

  // Only the quiz admin/owner or the room owner can activate Mini-Games in Kahoots
  const canConfigureDispute = Boolean(
    isAdmin ||
      !activeQuizInfo?.ownerUsername ||
      (currentUser && activeQuizInfo.ownerUsername.trim().toLowerCase() === currentUser.username.trim().toLowerCase())
  );

  // Dispute & Turn state
  const [disputeWinnerId, setDisputeWinnerId] = useState<number>(1);
  const [answeringTeamId, setAnsweringTeamId] = useState<number>(1);
  const [isPassed, setIsPassed] = useState<boolean>(false);
  const [isTiebreaker, setIsTiebreaker] = useState<boolean>(false);
  const [lastSelectedIndex, setLastSelectedIndex] = useState<number>(0);
  const [lastScoreBreakdown, setLastScoreBreakdown] = useState<ScoreBreakdown | null>(null);
  const [previousTeamsSnapshot, setPreviousTeamsSnapshot] = useState<Team[] | null>(null);

  // Round logs & Database status
  const [roundLogs, setRoundLogs] = useState<RoundLog[]>([]);
  const [isDbConnected, setIsDbConnected] = useState<boolean>(true);

  // Dynamic Questions State (Default SWOT + Custom Created / Imported)
  const [questions, setQuestions] = useState<Question[]>(() => {
    try {
      const cached = localStorage.getItem('swot_custom_questions');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return questionsData;
  });

  // Modals
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [isAdminAuthOpen, setIsAdminAuthOpen] = useState(false);
  const [isCreatorModalOpen, setIsCreatorModalOpen] = useState(false);
  const [isMyQuizzesModalOpen, setIsMyQuizzesModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isMobileKahootsOpen, setIsMobileKahootsOpen] = useState(false);
  const [isCommunityModalOpen, setIsCommunityModalOpen] = useState(false);
  const [isRoomConfigOpen, setIsRoomConfigOpen] = useState(false);
  const [isDynamicGuideOpen, setIsDynamicGuideOpen] = useState(false);
  const [isRemoteModalOpen, setIsRemoteModalOpen] = useState(false);

  // Unlock Web Audio and start pleasant background music on first user gesture
  useEffect(() => {
    const handleFirstGesture = () => {
      sound.unlockAndStartMusic();
    };
    window.addEventListener('pointerdown', handleFirstGesture, { once: true });
    window.addEventListener('keydown', handleFirstGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, []);

  const currentQuestion = questions[currentQuestionIndex] || questions[0];
  const answeringTeam = teams.find(t => t.id === answeringTeamId) || teams[0];
  const disputeWinnerTeam = teams.find(t => t.id === disputeWinnerId) || teams[0];

  // Request Admin (Password Protection: higoramaral)
  const handleOpenAdmin = () => {
    if (!isAdmin) return;
    const isAuth = sessionStorage.getItem('swot_admin_auth') === 'true';
    if (isAuth) {
      setIsAdminModalOpen(true);
    } else {
      setIsAdminAuthOpen(true);
    }
  };

  const handleAdminAuthSuccess = () => {
    setIsAdminAuthOpen(false);
    setIsAdminModalOpen(true);
  };

  const handleAdminLogout = () => {
    sessionStorage.removeItem('swot_admin_auth');
    setIsAdminModalOpen(false);
  };

  // Login & Logout Handlers
  const handleLoginSuccess = (user: UserAccount, remember: boolean = true) => {
    setCurrentUser(user);
    try {
      if (remember) {
        localStorage.setItem('fabrica_user', JSON.stringify(user));
        sessionStorage.removeItem('fabrica_user');
      } else {
        sessionStorage.setItem('fabrica_user', JSON.stringify(user));
        localStorage.removeItem('fabrica_user');
      }
    } catch {}
  };

  const handleLogoutUser = () => {
    setCurrentUser(null);
    try {
      localStorage.removeItem('fabrica_user');
      sessionStorage.removeItem('fabrica_user');
    } catch {}
  };

  const handleProfileUpdated = (updatedUser: UserAccount) => {
    setCurrentUser(updatedUser);
    try {
      localStorage.setItem('fabrica_user', JSON.stringify(updatedUser));
    } catch {}
  };

  const handleJoinCurrentUserToTeam = (teamId: number) => {
    if (!currentUser) return;
    sound.playTone(650, 0.15, 'sine', 0.2);
    handleAddParticipant(teamId, currentUser.displayName, currentUser.avatar);
  };

  // Load shared quiz if ?quiz=FQ-XXXX is in URL once logged in
  useEffect(() => {
    if (!currentUser || !pendingQuizCode) return;
    dbService.getQuizByCode(pendingQuizCode).then(res => {
      if (res.success && res.quiz && res.quiz.questions.length > 0) {
        setQuestions(res.quiz.questions);
        setActiveQuizInfo({
          title: res.quiz.title,
          shareCode: res.quiz.shareCode,
          ownerUsername: res.quiz.ownerUsername,
        });
        setCurrentQuestionIndex(0);
        setStage('intro');
      }
      setPendingQuizCode(null);
    });
  }, [currentUser, pendingQuizCode]);

  // Save Custom Questions from Creator
  const handleSaveQuestions = (newQuestions: Question[], quizTitle?: string, shareCode?: string, ownerUsername?: string) => {
    setQuestions(newQuestions);
    if (quizTitle || shareCode) {
      setActiveQuizInfo({
        title: quizTitle || 'Meu Quiz',
        shareCode,
        ownerUsername: ownerUsername || currentUser?.username,
      });
    }
    const isTwoTeamBibleQuiz = newQuestions.some(q => q.category === 'Bíblia Evangélica');
    const baseTeams = teams.map(t => ({
      ...t,
      points: 0,
      candies: 0,
      chocolates: 0,
      answersCorrect: 0,
      answersWrong: 0,
      streak: 0,
      isWinner: false,
      powerUpsUsed: undefined,
    }));
    if (isTwoTeamBibleQuiz) {
      setParticipationMode('equipes');
      if (baseTeams.length > 2 && baseTeams.slice(2).every(t => t.participants.length === 0)) {
        const twoTeams = baseTeams.slice(0, 2);
        updateTeamsState(twoTeams);
        if (!twoTeams.some(t => t.id === answeringTeamId)) {
          setAnsweringTeamId(twoTeams[0].id);
        }
        if (!twoTeams.some(t => t.id === disputeWinnerId)) {
          setDisputeWinnerId(twoTeams[0].id);
        }
      } else {
        updateTeamsState(baseTeams);
      }
    } else {
      updateTeamsState(baseTeams);
    }
    setRoundLogs([]);
    lastSyncedLogsCountRef.current = 0;
    setIsPassed(false);
    setIsTiebreaker(false);
    setQuizzesRefreshKey(prev => prev + 1);
    dbService.setStage(sessionId, 'intro');
    try {
      localStorage.setItem('swot_custom_questions', JSON.stringify(newQuestions));
    } catch {}
    setCurrentQuestionIndex(0);
    setStage('intro');
    mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Report per-Kahoot run progress & winner to DB
  useEffect(() => {
    if (!currentUser || !activeQuizInfo?.shareCode) return;
    if (stage === 'intro' && roundLogs.length === 0) return;

    const declaredWinner = teams.find(t => t.isWinner);
    const topTeam = [...teams].sort((a, b) => b.points - a.points)[0];
    const isFinished = stage === 'podium' || Boolean(declaredWinner);
    const winnerTeam = isFinished ? (declaredWinner || topTeam) : undefined;
    const progressQ = Math.min(currentQuestionIndex + 1, questions.length);
    const runKey = `${activeQuizInfo.shareCode}:${sessionId}:${isFinished ? 'finished' : 'playing'}:${progressQ}:${winnerTeam?.id || ''}:${winnerTeam?.points || 0}`;
    if (lastReportedRunRef.current === runKey) return;
    lastReportedRunRef.current = runKey;

    dbService.reportQuizRun({
      shareCode: activeQuizInfo.shareCode,
      sessionId,
      playerUsername: currentUser.username,
      playerName: currentUser.displayName,
      playerAvatar: currentUser.avatar,
      status: isFinished ? 'finished' : 'playing',
      currentQuestion: progressQ,
      totalQuestions: questions.length,
      winnerTeamName: winnerTeam ? winnerTeam.name : undefined,
      winnerPoints: winnerTeam ? winnerTeam.points : undefined,
      winnerMembers: winnerTeam
        ? winnerTeam.participants.map(p => p.name).join(', ')
        : undefined,
    });
  }, [
    currentUser?.username,
    activeQuizInfo?.shareCode,
    stage,
    currentQuestionIndex,
    questions.length,
    teams,
    sessionId,
    roundLogs.length,
  ]);

  // Register or fetch room creator when entering a room
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    dbService
      .initSession(
        sessionId,
        activeQuizInfo?.title || 'Sessão ArenaQuiz',
        currentUser.username,
        currentUser.displayName,
        false
      )
      .then(hostInfo => {
        if (!cancelled && hostInfo?.hostUsername) {
          setRoomHost({
            username: hostInfo.hostUsername,
            displayName: hostInfo.hostName || hostInfo.hostUsername,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [currentUser?.username, sessionId]);

  // Sync with Neon Database when logged in & tab is visible (every 3.5s)
  useEffect(() => {
    if (!currentUser) return;
    let isMounted = true;

    const syncWithDb = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (isSyncingRef.current) return;
      isSyncingRef.current = true;
      try {
        const data = await dbService.loadState(sessionId);
        if (!isMounted || !data) return;
        setIsDbConnected(true);

        if (data.session?.host_username) {
          const nextUser = data.session.host_username;
          const nextName = data.session.host_name || nextUser;
          setRoomHost(prev =>
            prev?.username === nextUser && prev?.displayName === nextName
              ? prev
              : { username: nextUser, displayName: nextName }
          );
        }
        if (
          participationMode === 'equipes' &&
          stage === 'intro' &&
          data.session?.current_stage === 'question_intro'
        ) {
          sound.startLobbyMusic();
          setStage('question_intro');
        }

        const seenNames = new Set<string>();
        const rawParticipants: Participant[] = (data.participants || [])
          .map((p: any) => ({
            id: String(p.id),
            name: String(p.name || p.user_name || 'Aluno').trim(),
            avatar: p.avatar || '👨‍💻',
            teamId: Number(p.teamId || p.team_id || 1),
            joinedAt: p.joinedAt || p.joined_at || new Date().toISOString(),
            isRepresentative: Boolean(p.isRepresentative || p.is_active_representative),
          }))
          .filter((p: Participant) => {
            const key = p.name.toLowerCase();
            if (seenNames.has(key)) return false;
            seenNames.add(key);
            return true;
          });

        setTeams(prev => {
          const next = prev.map(pt => {
            const remoteTeam = data.teams?.find((rt: any) => Number(rt.id) === pt.id);
            const teamParticipants = rawParticipants.filter(p => p.teamId === pt.id);

            return {
              ...pt,
              name: remoteTeam?.name || pt.name,
              points: remoteTeam ? Math.max(pt.points, remoteTeam.points ?? 0) : pt.points,
              candies: remoteTeam ? Math.max(pt.candies, remoteTeam.candies ?? 0) : pt.candies,
              chocolates: remoteTeam ? Math.max(pt.chocolates, remoteTeam.chocolates ?? 0) : pt.chocolates,
              answersCorrect: remoteTeam ? Math.max(pt.answersCorrect, remoteTeam.answers_correct ?? 0) : pt.answersCorrect,
              answersWrong: remoteTeam ? Math.max(pt.answersWrong, remoteTeam.answers_wrong ?? 0) : pt.answersWrong,
              isWinner: remoteTeam?.is_winner ?? pt.isWinner,
              participants: teamParticipants,
            };
          });
          const nextJson = JSON.stringify(next);
          if (nextJson === lastSyncedTeamsJsonRef.current) return prev;
          lastSyncedTeamsJsonRef.current = nextJson;
          return next;
        });

        if (data.logs && data.logs.length > 0 && data.logs.length !== lastSyncedLogsCountRef.current) {
          lastSyncedLogsCountRef.current = data.logs.length;
          setRoundLogs(data.logs.map((l: any) => ({
            id: String(l.id),
            questionId: l.question_id,
            questionTitle: questionsData.find(q => q.id === l.question_id)?.question || `Pergunta #${l.question_id}`,
            category: questionsData.find(q => q.id === l.question_id)?.category || 'SWOT',
            disputeWinnerTeamId: l.dispute_winner_team_id,
            answeringTeamId: l.answering_team_id,
            disputeMode: l.dispute_mode,
            isPassed: l.is_passed,
            selectedOptionIndex: l.selected_index,
            correctOptionIndex: questionsData.find(q => q.id === l.question_id)?.correctIndex || 0,
            isCorrect: l.is_correct,
            pointsAwarded: l.points_awarded,
            timestamp: l.created_at || new Date().toISOString(),
          })));
        }
      } catch (err) {
        console.warn('DB Sync error:', err);
        if (isMounted) setIsDbConnected(false);
      } finally {
        isSyncingRef.current = false;
      }
    };

    syncWithDb();
    const pollMs = stage === 'intro' || stage === 'podium' ? 6000 : 3000;
    const interval = setInterval(syncWithDb, pollMs);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') syncWithDb();
    };
    const handleFocus = () => syncWithDb();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('arenaquiz_sync');
      channel.onmessage = () => syncWithDb();
    }

    return () => {
      isMounted = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      channel?.close();
    };
  }, [sessionId, currentUser, stage]);

  // Save teams whenever updated (optionally debounced for keystrokes)
  const updateTeamsState = (newTeams: Team[], debounceSync = false) => {
    setTeams(newTeams);
    lastSyncedTeamsJsonRef.current = JSON.stringify(newTeams);
    if (debounceSync) {
      if (syncTeamsTimerRef.current) window.clearTimeout(syncTeamsTimerRef.current);
      syncTeamsTimerRef.current = window.setTimeout(() => {
        dbService.syncTeams(sessionId, newTeams);
      }, 450);
    } else {
      dbService.syncTeams(sessionId, newTeams);
    }
  };

  // Add Participant to Team (enforces 1 group per participant + optimistic UI update)
  const handleAddParticipant = async (teamId: number, userName: string, avatar: string = '👨‍💻') => {
    const cleanName = userName.trim();
    const normalizedName = cleanName.toLowerCase();
    if (!normalizedName) return;

    const lockKey = `${sessionId}:${normalizedName}`;
    if (joiningParticipantsRef.current.has(lockKey)) return;

    const existingTeam = teams.find(t =>
      t.participants.some(
        p => (p.name || (p as any).user_name || '').trim().toLowerCase() === normalizedName
      )
    );
    if (existingTeam) {
      if (existingTeam.id === teamId) {
        showAlert(`${cleanName} já está participando do ${existingTeam.name}!`, 'info');
      } else {
        showAlert(
          `${cleanName} já está no ${existingTeam.name}! Cada usuário pode participar de apenas 1 grupo.`,
          'warning'
        );
      }
      return;
    }

    joiningParticipantsRef.current.add(lockKey);
    const tempId = 'p_temp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const optimisticParticipant: Participant = {
      id: tempId,
      name: cleanName,
      avatar,
      teamId,
      joinedAt: new Date().toISOString(),
    };

    try {
      let alreadyAdded = false;
      setTeams(prev => {
        if (
          prev.some(t =>
            t.participants.some(
              p => (p.name || (p as any).user_name || '').trim().toLowerCase() === normalizedName
            )
          )
        ) {
          alreadyAdded = true;
          return prev;
        }
        const updated = prev.map(t =>
          t.id === teamId
            ? { ...t, participants: [...t.participants, optimisticParticipant] }
            : t
        );
        lastSyncedTeamsJsonRef.current = JSON.stringify(updated);
        return updated;
      });

      if (alreadyAdded) return;

      const participant = await dbService.addParticipant(sessionId, teamId, cleanName, avatar);
      setTeams(prev => {
        const reconciled = prev.map(t => {
          const targetTeamId = Number(participant.teamId || teamId);
          if (t.id !== teamId && t.id !== targetTeamId) return t;
          const seen = new Set<string>();
          const nextParticipants = t.participants
            .map(p => (p.id === tempId ? { ...participant, teamId: targetTeamId } : p))
            .filter(p => {
              const key = (p.name || '').trim().toLowerCase();
              if (!key || seen.has(key)) return false;
              seen.add(key);
              return true;
            });
          return { ...t, participants: nextParticipants };
        });
        lastSyncedTeamsJsonRef.current = JSON.stringify(reconciled);
        dbService.syncTeams(sessionId, reconciled);
        return reconciled;
      });
    } finally {
      joiningParticipantsRef.current.delete(lockKey);
    }
  };

  // Remove Participant from Team (Optimistic UI update for instant feedback)
  const handleRemoveParticipant = async (teamId: number, participantId: string, userName: string) => {
    setTeams(prev => {
      const updated = prev.map(t => {
        if (t.id === teamId) {
          return {
            ...t,
            participants: t.participants.filter(p => p.id !== participantId && p.name !== userName),
          };
        }
        return t;
      });
      lastSyncedTeamsJsonRef.current = JSON.stringify(updated);
      return updated;
    });

    await dbService.removeParticipant(sessionId, participantId, userName);
  };

  // Admin Declares Winner Directly!
  const handleDeclareWinner = async (winnerTeamId: number) => {
    sound.playCorrect();
    await dbService.declareWinner(sessionId, winnerTeamId);

    const updated = teams.map(t => ({
      ...t,
      isWinner: t.id === winnerTeamId,
      points: t.id === winnerTeamId ? Math.max(t.points, 5000) : t.points
    }));
    updateTeamsState(updated);
    setStage('podium');
  };

  // Generic Team updater for Admin adjustments
  const handleUpdateTeam = (teamId: number, updater: (t: Team) => Team) => {
    const updated = teams.map(t => t.id === teamId ? updater(t) : t);
    updateTeamsState(updated);
  };

  // Team name update (debounced DB sync)
  const handleUpdateTeamName = (teamId: number, newName: string) => {
    const updated = teams.map(t => (t.id === teamId ? { ...t, name: newName } : t));
    updateTeamsState(updated, true);
  };

  // Add new competing group/team
  const handleAddTeam = (name: string, colorIdx?: number) => {
    const palette = [
      { color: '#E21B3C', bgClass: 'bg-kahoot-red', borderClass: 'border-kahoot-red', textClass: 'text-kahoot-red', glowClass: 'shadow-neon-red' },
      { color: '#1368CE', bgClass: 'bg-kahoot-blue', borderClass: 'border-kahoot-blue', textClass: 'text-kahoot-blue', glowClass: 'shadow-neon-blue' },
      { color: '#D89E00', bgClass: 'bg-kahoot-yellow', borderClass: 'border-kahoot-yellow', textClass: 'text-kahoot-yellow', glowClass: 'shadow-neon-yellow' },
      { color: '#26890C', bgClass: 'bg-kahoot-green', borderClass: 'border-kahoot-green', textClass: 'text-kahoot-green', glowClass: 'shadow-neon-green' },
      { color: '#9333EA', bgClass: 'bg-purple-600', borderClass: 'border-purple-500', textClass: 'text-purple-400', glowClass: 'shadow-lg shadow-purple-500/30' },
      { color: '#06B6D4', bgClass: 'bg-cyan-600', borderClass: 'border-cyan-500', textClass: 'text-cyan-400', glowClass: 'shadow-lg shadow-cyan-500/30' },
      { color: '#EC4899', bgClass: 'bg-pink-600', borderClass: 'border-pink-500', textClass: 'text-pink-400', glowClass: 'shadow-lg shadow-pink-500/30' },
      { color: '#F97316', bgClass: 'bg-orange-600', borderClass: 'border-orange-500', textClass: 'text-orange-400', glowClass: 'shadow-lg shadow-orange-500/30' },
    ];
    const nextId = teams.reduce((max, t) => Math.max(max, t.id), 0) + 1;
    const style = palette[(colorIdx ?? (teams.length)) % palette.length];
    const newTeam: Team = {
      id: nextId,
      name: name.trim() || `Grupo ${nextId}`,
      ...style,
      points: 0,
      candies: 0,
      chocolates: 0,
      answersCorrect: 0,
      answersWrong: 0,
      participants: [],
    };
    updateTeamsState([...teams, newTeam]);
  };

  // Remove competing group/team (minimum 2 teams)
  const handleRemoveTeam = (teamId: number) => {
    if (teams.length <= 2) return;
    const remaining = teams.filter(t => t.id !== teamId);
    updateTeamsState(remaining);
    if (answeringTeamId === teamId && remaining[0]) {
      setAnsweringTeamId(remaining[0].id);
    }
    if (disputeWinnerId === teamId && remaining[0]) {
      setDisputeWinnerId(remaining[0].id);
    }
  };

  // Bulk update all teams (Admin)
  const handleUpdateAllTeams = (updater: (t: Team) => Team) => {
    updateTeamsState(teams.map(updater));
  };

  // Move participant between teams (Admin)
  const handleMoveParticipant = (fromTeamId: number, toTeamId: number, participantId: string) => {
    if (fromTeamId === toTeamId) return;
    setTeams(prev => {
      let moved: Participant | null = null;
      const without = prev.map(t => {
        if (t.id === fromTeamId) {
          const found = t.participants.find(p => p.id === participantId);
          if (found) moved = { ...found, teamId: toTeamId };
          return { ...t, participants: t.participants.filter(p => p.id !== participantId) };
        }
        return t;
      });
      if (!moved) return prev;
      const movedParticipant: Participant = moved;
      const updated = without.map(t => {
        if (t.id === toTeamId) {
          return { ...t, participants: [...t.participants, movedParticipant] };
        }
        return t;
      });
      dbService.syncTeams(sessionId, updated);
      return updated;
    });
  };

  // Restore default ArenaQuiz questions (Admin)
  const handleRestoreDefaultQuestions = () => {
    setQuestions(questionsData);
    setActiveQuizInfo(null);
    setCurrentQuestionIndex(0);
  };

  const handleShuffleQuestions = () => {
    setQuestions(prev => shuffleQuestionsAndOptions(prev));
    setCurrentQuestionIndex(0);
    sound.playCorrect();
    showAlert('Perguntas e alternativas embaralhadas!', 'success');
  };

  const handleChangeRoomPin = (nextPin?: string) => {
    const isNewRoom = !nextPin;
    const clean = setSessionId(nextPin || generateRoomPin());
    setSessionIdState(clean);
    lastSyncedTeamsJsonRef.current = '';
    lastSyncedLogsCountRef.current = 0;
    setRoundLogs([]);
    setTeams(initialTeams);
    if (isNewRoom && currentUser) {
      setRoomHost({ username: currentUser.username, displayName: currentUser.displayName });
      dbService.initSession(clean, activeQuizInfo?.title || 'Sessão ArenaQuiz', currentUser.username, currentUser.displayName, true);
    } else {
      setRoomHost(null);
    }
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (clean === 'sala-principal') {
        url.searchParams.delete('sala');
      } else {
        url.searchParams.set('sala', clean);
      }
      window.history.replaceState({}, '', url.toString());
    }
    showAlert(`Conectado à sala ao vivo: ${clean}`, 'success');
    if (isNewRoom) {
      setIsRoomConfigOpen(true);
    }
  };

  const handleApplyRoomSettings = (settings: RoomSettings) => {
    setParticipationMode(settings.participationMode);
    setGameMode(settings.gameMode);
    setQuestionDuration(settings.questionDuration);
    setPointsPerCorrect(settings.pointsPerCorrect);
    if (canConfigureDispute && settings.disputeMode) {
      setDisputeMode(settings.disputeMode);
    }

    const palette = [
      { color: '#E21B3C', bgClass: 'bg-kahoot-red', borderClass: 'border-kahoot-red', textClass: 'text-kahoot-red', glowClass: 'shadow-neon-red' },
      { color: '#1368CE', bgClass: 'bg-kahoot-blue', borderClass: 'border-kahoot-blue', textClass: 'text-kahoot-blue', glowClass: 'shadow-neon-blue' },
      { color: '#D89E00', bgClass: 'bg-kahoot-yellow', borderClass: 'border-kahoot-yellow', textClass: 'text-kahoot-yellow', glowClass: 'shadow-neon-yellow' },
      { color: '#26890C', bgClass: 'bg-kahoot-green', borderClass: 'border-kahoot-green', textClass: 'text-kahoot-green', glowClass: 'shadow-neon-green' },
      { color: '#9333EA', bgClass: 'bg-purple-600', borderClass: 'border-purple-500', textClass: 'text-purple-400', glowClass: 'shadow-lg shadow-purple-500/30' },
      { color: '#06B6D4', bgClass: 'bg-cyan-600', borderClass: 'border-cyan-500', textClass: 'text-cyan-400', glowClass: 'shadow-lg shadow-cyan-500/30' },
    ];

    if (settings.participationMode === 'equipes') {
      const targetCount = Math.max(2, Math.min(6, settings.teamCount));
      const nextTeams: Team[] = Array.from({ length: targetCount }, (_, idx) => {
        const existing = teams[idx];
        if (existing) {
          return {
            ...existing,
            name: existing.name.startsWith('Jogador ') ? (initialTeams[idx]?.name || `Grupo ${idx + 1}`) : existing.name,
          };
        }
        const preset = initialTeams[idx];
        if (preset) return { ...preset, participants: [] };
        const style = palette[idx % palette.length];
        return {
          id: idx + 1,
          name: `Grupo ${idx + 1}`,
          ...style,
          points: 0,
          candies: 0,
          chocolates: 0,
          answersCorrect: 0,
          answersWrong: 0,
          participants: [],
        };
      });
      updateTeamsState(nextTeams);
      if (!nextTeams.some(t => t.id === answeringTeamId)) {
        setAnsweringTeamId(nextTeams[0].id);
      }
      if (!nextTeams.some(t => t.id === disputeWinnerId)) {
        setDisputeWinnerId(nextTeams[0].id);
      }
    } else {
      const nextTeams = teams.map((t, idx) => ({
        ...t,
        name: t.participants[0]?.name ? t.participants[0].name : `Jogador ${idx + 1}`,
      }));
      updateTeamsState(nextTeams);
    }

    showAlert('Configurações da sala atualizadas!', 'success');
  };

  // Start the Quiz (in team mode, only the room creator can start so all teams begin together)
  const handleStartGame = async () => {
    if (participationMode === 'equipes' && !isRoomHost) {
      showAlert(
        `Apenas o criador da sala (${roomHost?.displayName || `@${roomHost?.username}`}) pode iniciar o jogo para que todas as equipes comecem juntas.`,
        'warning'
      );
      return;
    }
    const res = await dbService.startGame(sessionId, currentUser?.username);
    if (!res.success) {
      showAlert(res.error || 'Apenas o criador da sala pode iniciar o jogo.', 'warning');
      return;
    }
    sound.startLobbyMusic();
    setStage('question_intro');
  };

  // Dispute Resolved (winner chosen, optional pass to rival)
  const handleDisputeResolved = (winnerId: number, passedToId?: number) => {
    setDisputeWinnerId(winnerId);
    if (passedToId) {
      setAnsweringTeamId(passedToId);
      setIsPassed(true);
    } else {
      setAnsweringTeamId(winnerId);
      setIsPassed(false);
    }
    setStage('question_play');
  };

  // Answer selected in question_play
  const handleAnswerSelected = (
    selectedIdx: number,
    timeLeft: number,
    powerUps?: { usedFiftyFifty?: boolean; doublePoints?: boolean; shield?: boolean }
  ) => {
    setLastSelectedIndex(selectedIdx);
    setPreviousTeamsSnapshot(teams.map(t => ({ ...t })));
    const isCorrect = selectedIdx === currentQuestion.correctIndex;
    const isFinalDouble = !isTiebreaker && questions.length > 1 && currentQuestionIndex === questions.length - 1;
    const currentTeam = teams.find(t => t.id === answeringTeamId);
    const breakdown = calculateRoundScore({
      isCorrect,
      pointsPerCorrect,
      timeLeft,
      questionDuration,
      currentStreak: currentTeam?.streak || 0,
      isFinalDouble,
      usedDoublePoints: powerUps?.doublePoints,
      usedShield: powerUps?.shield,
    });
    setLastScoreBreakdown(breakdown);
    const nextStreak = breakdown.nextStreak;
    const pointsAwarded = breakdown.totalPoints;

    const updatedTeams = teams.map(t => {
      if (t.id === answeringTeamId) {
        const nextPowerUps = {
          fiftyFifty: Boolean(t.powerUpsUsed?.fiftyFifty || powerUps?.usedFiftyFifty),
          doublePoints: Boolean(t.powerUpsUsed?.doublePoints || powerUps?.doublePoints),
          shield: Boolean(t.powerUpsUsed?.shield || powerUps?.shield),
        };
        if (isCorrect) {
          return {
            ...t,
            points: t.points + pointsAwarded,
            answersCorrect: t.answersCorrect + 1,
            candies: t.candies + 1,
            streak: nextStreak,
            powerUpsUsed: nextPowerUps,
          };
        } else {
          return {
            ...t,
            answersWrong: t.answersWrong + 1,
            streak: nextStreak,
            powerUpsUsed: nextPowerUps,
          };
        }
      }

      // If question was passed and answering rival got it WRONG, give bonus to original dispute winner
      if (isPassed && !isCorrect && t.id === disputeWinnerId) {
        return {
          ...t,
          points: t.points + 500,
          candies: t.candies + 1,
        };
      }

      return t;
    });

    updateTeamsState(updatedTeams);

    // Record round log in memory & database
    const newLog: RoundLog = {
      id: 'log_' + Date.now(),
      questionId: currentQuestion.id,
      questionTitle: currentQuestion.question,
      category: currentQuestion.category,
      disputeWinnerTeamId: disputeWinnerId,
      answeringTeamId,
      disputeMode,
      isPassed,
      selectedOptionIndex: selectedIdx,
      correctOptionIndex: currentQuestion.correctIndex,
      isCorrect,
      pointsAwarded,
      timestamp: new Date().toISOString(),
    };

    setRoundLogs(prev => [newLog, ...prev]);
    dbService.logRound(sessionId, {
      questionId: currentQuestion.id,
      questionTitle: currentQuestion.question,
      category: currentQuestion.category,
      disputeWinnerTeamId: disputeWinnerId,
      answeringTeamId,
      disputeMode,
      isPassed,
      selectedOptionIndex: selectedIdx,
      correctOptionIndex: currentQuestion.correctIndex,
      isCorrect,
      pointsAwarded,
    });

    setStage('verdict');
  };

  // Deliver Brinde (Candy / Chocolate)
  const handleAwardBrinde = (teamId: number, type: 'candy' | 'chocolate') => {
    const updated = teams.map(t => {
      if (t.id === teamId) {
        return {
          ...t,
          candies: type === 'candy' ? t.candies + 1 : t.candies,
          chocolates: type === 'chocolate' ? t.chocolates + 1 : t.chocolates,
        };
      }
      return t;
    });
    updateTeamsState(updated);
  };

  // Reassign answer points in verdict
  const handleReassignAnswer = (newTeamId: number, isCorrect: boolean) => {
    if (isCorrect) {
      const updated = teams.map(t => {
        if (t.id === newTeamId) {
          return {
            ...t,
            points: t.points + 1000,
            answersCorrect: t.answersCorrect + 1,
            candies: t.candies + 1,
          };
        }
        return t;
      });
      updateTeamsState(updated);
      sound.playCorrect();
    }
  };

  // Next Question or Podium (with Sudden Death Tiebreaker if tied for 1st)
  const handleNextQuestion = () => {
    if (currentQuestionIndex < questions.length - 1) {
      setCurrentQuestionIndex(prev => prev + 1);
      setStage('question_intro');
      return;
    }

    const sortedByPts = [...teams].sort((a, b) => b.points - a.points);
    const hasTieForFirst =
      !isTiebreaker &&
      sortedByPts.length >= 2 &&
      sortedByPts[0].points > 0 &&
      sortedByPts[0].points === sortedByPts[1].points;

    if (hasTieForFirst) {
      const isBibleQuiz = questions.some(q => q.category === 'Bíblia Evangélica');
      const tiebreakerQuestion: Question = isBibleQuiz
        ? {
            id: Date.now(),
            category: 'Desempate • Bíblia Evangélica',
            theme: 'CONTROLE',
            question: 'Qual versículo declara: "Lâmpada para os meus pés é a tua palavra e luz, para os meus caminhos"?',
            options: [
              { text: 'Gênesis 1:1', symbol: 'triangle', color: 'bg-kahoot-red' },
              { text: 'Salmos 119:105', symbol: 'diamond', color: 'bg-kahoot-blue' },
              { text: 'Provérbios 3:5', symbol: 'circle', color: 'bg-kahoot-yellow' },
              { text: 'Apocalipse 22:21', symbol: 'square', color: 'bg-kahoot-green' },
            ],
            correctIndex: 1,
            caseRelation: 'Rodada de desempate automática',
            explanation: 'Salmos 119:105 exalta a Palavra de Deus como lâmpada para os pés e luz para os caminhos do crente.',
          }
        : {
            id: Date.now(),
            category: 'Desempate • Morte Súbita',
            theme: 'CONTROLE',
            question: 'Em arquitetura de software e sistemas web, qual protocolo garante comunicação criptografada de ponta a ponta entre navegador e servidor?',
            options: [
              { text: 'HTTP/1.1 sem TLS', symbol: 'triangle', color: 'bg-kahoot-red' },
              { text: 'HTTPS (TLS/SSL)', symbol: 'diamond', color: 'bg-kahoot-blue' },
              { text: 'FTP em texto puro', symbol: 'circle', color: 'bg-kahoot-yellow' },
              { text: 'Telnet porta 23', symbol: 'square', color: 'bg-kahoot-green' },
            ],
            correctIndex: 1,
            caseRelation: 'Rodada de desempate automática',
            explanation: 'HTTPS utiliza TLS/SSL para criptografar os dados trafegados entre cliente e servidor.',
          };
      setQuestions(prev => [...prev, tiebreakerQuestion]);
      setCurrentQuestionIndex(prev => prev + 1);
      setIsTiebreaker(true);
      showAlert('Empate no 1º lugar! Rodada Morte Súbita ativada!', 'warning');
      setStage('question_intro');
      return;
    }

    setIsTiebreaker(false);
    setStage('podium');
  };

  // Reset only team scores/stats (keeps teams & participants intact)
  const handleResetScores = () => {
    const zeroedTeams = teams.map(t => ({
      ...t,
      points: 0,
      candies: 0,
      chocolates: 0,
      answersCorrect: 0,
      answersWrong: 0,
      streak: 0,
      isWinner: false,
      powerUpsUsed: undefined,
    }));
    updateTeamsState(zeroedTeams);
    dbService.resetScores(sessionId);
    setRoundLogs([]);
    lastSyncedLogsCountRef.current = 0;
    setCurrentQuestionIndex(0);
    setIsPassed(false);
    setIsTiebreaker(false);
    showAlert('Pontuações das equipes zeradas com sucesso!', 'success');
  };

  // Reset Game
  const handleResetGame = async () => {
    await dbService.resetGame(sessionId);
    const resetTeams = teams.map(t => ({
      ...t,
      points: 0,
      candies: 0,
      chocolates: 0,
      answersCorrect: 0,
      answersWrong: 0,
      streak: 0,
      isWinner: false,
      powerUpsUsed: undefined,
      participants: [],
    }));
    updateTeamsState(resetTeams);
    setRoundLogs([]);
    setCurrentQuestionIndex(0);
    setIsPassed(false);
    setIsTiebreaker(false);
    setLastScoreBreakdown(null);
    setPreviousTeamsSnapshot(null);
    setStage('intro');
    mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!currentUser) {
    return (
      <>
        <AlertToast />
        <ConfirmModal />
        <LoginView
          onLoginSuccess={handleLoginSuccess}
          pendingQuizCode={pendingQuizCode}
        />
      </>
    );
  }

  const isPlaying = stage !== 'intro';

  return (
    <div className="min-h-screen lg:h-screen bg-grid-pattern text-white flex flex-col font-sans select-none overflow-x-hidden lg:overflow-hidden">
      <AlertToast />
      <ConfirmModal />
      {/* Top Header */}
      <HostHeader
        onOpenAdminModal={handleOpenAdmin}
        onOpenCreatorModal={() => setIsCreatorModalOpen(true)}
        onOpenMyQuizzesModal={() => setIsMyQuizzesModalOpen(true)}
        onOpenCommunityModal={() => setIsCommunityModalOpen(true)}
        onOpenProfileModal={() => setIsProfileModalOpen(true)}
        onOpenRemoteModal={() => setIsRemoteModalOpen(true)}
        onGoHome={() => {
          if (stage !== 'intro') {
            dbService.setStage(sessionId, 'intro');
            setStage('intro');
          }
          mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        isPlaying={isPlaying}
        sessionId={sessionId}
        currentUser={currentUser}
        onLogoutUser={handleLogoutUser}
        isAdmin={isAdmin}
      />

      {/* Main Body + Right Sidebar (Sidebar auto-hides during active Kahoot gameplay for full-screen focus) */}
      <div className="flex-1 min-h-0 flex w-full">
        <main
          ref={mainRef}
          className={`flex-1 min-w-0 w-full min-h-0 lg:overflow-y-auto flex flex-col items-center p-2.5 sm:p-4 sm:pb-6 lg:p-6 ${
            isPlaying ? 'pb-6' : 'pb-24'
          }`}
        >
          <div className="w-full my-auto flex flex-col items-center">
        {stage === 'intro' && (
          <IntroSetupView
            teams={teams}
            currentUser={currentUser}
            onUpdateTeamName={handleUpdateTeamName}
            onStartGame={handleStartGame}
            onOpenCreatorModal={() => setIsCreatorModalOpen(true)}
            onOpenMyQuizzesModal={() => setIsMyQuizzesModalOpen(true)}
            activeQuizInfo={activeQuizInfo}
            questions={questions}
            onClearActiveQuiz={handleRestoreDefaultQuestions}
            onShuffleQuestions={handleShuffleQuestions}
            sessionId={sessionId}
            onChangeRoomPin={handleChangeRoomPin}
            gameMode={gameMode}
            onSetGameMode={setGameMode}
            participationMode={participationMode}
            disputeMode={disputeMode}
            isRoomHost={isRoomHost}
            roomHost={roomHost}
            onOpenRoomConfig={() => setIsRoomConfigOpen(true)}
            onOpenDynamicGuide={() => setIsDynamicGuideOpen(true)}
            onOpenActiveQuizAdmin={
              activeQuizInfo?.shareCode
                ? () =>
                    setManagingQuiz({
                      id: 0,
                      shareCode: activeQuizInfo.shareCode!,
                      ownerUsername: activeQuizInfo.ownerUsername || currentUser.username,
                      ownerName: currentUser.displayName,
                      title: activeQuizInfo.title,
                      questions,
                      createdAt: new Date().toISOString(),
                    })
                : undefined
            }
            onAddParticipant={handleAddParticipant}
            onRemoveParticipant={handleRemoveParticipant}
            onAddTeam={handleAddTeam}
            onRemoveTeam={handleRemoveTeam}
          />
        )}

        {stage === 'question_intro' && (
          <QuestionIntroBanner
            question={currentQuestion}
            questionIndex={currentQuestionIndex}
            totalQuestions={questions.length}
            teams={teams}
            isTiebreaker={isTiebreaker}
            disputeMode={disputeMode}
            onBack={() => {
              dbService.setStage(sessionId, 'intro');
              setStage('intro');
            }}
            onProceedToQuestion={(chosenTeamId?: number) => {
              const fallbackId = teams[currentQuestionIndex % teams.length]?.id ?? teams[0]?.id ?? 1;
              if (chosenTeamId !== undefined) {
                setAnsweringTeamId(chosenTeamId);
                setIsPassed(false);
                setStage('question_play');
                return;
              }
              if (disputeMode !== 'direto') {
                setStage('dispute');
                return;
              }
              setAnsweringTeamId(fallbackId);
              setIsPassed(false);
              setStage('question_play');
            }}
          />
        )}

        {stage === 'question_play' && (
          <QuestionPlayView
            question={currentQuestion}
            questionIndex={currentQuestionIndex}
            totalQuestions={questions.length}
            questionDuration={questionDuration}
            answeringTeam={answeringTeam}
            disputeWinnerTeam={disputeWinnerTeam}
            isPassed={isPassed}
            gameMode={gameMode}
            isTiebreaker={isTiebreaker}
            onAnswerSelected={handleAnswerSelected}
            allTeams={teams}
            onSelectAnsweringTeam={(teamId) => {
              setAnsweringTeamId(teamId);
            }}
            onOpenRemote={() => setIsRemoteModalOpen(true)}
            sessionId={sessionId}
          />
        )}

        <Suspense fallback={<div className="text-xs text-slate-400 py-10">Carregando...</div>}>
          {stage === 'dispute' && disputeMode === 'peao' && (
            <SpinningTopDispute
              teams={teams}
              onDisputeResolved={handleDisputeResolved}
              questionNumber={currentQuestionIndex + 1}
            />
          )}

          {stage === 'dispute' && disputeMode === 'buzzer' && (
            <BuzzerDispute
              teams={teams}
              onDisputeResolved={handleDisputeResolved}
              questionNumber={currentQuestionIndex + 1}
            />
          )}

          {stage === 'dispute' && disputeMode === 'alvo' && (
            <TargetDispute
              teams={teams}
              onDisputeResolved={handleDisputeResolved}
              questionNumber={currentQuestionIndex + 1}
            />
          )}

          {stage === 'verdict' && (
            <VerdictView
              question={currentQuestion}
              selectedIndex={lastSelectedIndex}
              pointsAwarded={roundLogs[0]?.pointsAwarded}
              scoreBreakdown={lastScoreBreakdown}
              answeringTeam={answeringTeam}
              disputeWinnerTeam={disputeWinnerTeam}
              isPassed={isPassed}
              gameMode={gameMode}
              onAwardBrinde={handleAwardBrinde}
              onContinue={() => setStage('scoreboard')}
              onReassignAnswer={handleReassignAnswer}
              allTeams={teams}
            />
          )}

          {stage === 'scoreboard' && (
            <ScoreboardView
              teams={teams}
              previousTeams={previousTeamsSnapshot}
              questionNumber={currentQuestionIndex + 1}
              totalQuestions={questions.length}
              onNextQuestion={handleNextQuestion}
            />
          )}

          {stage === 'podium' && (
            <PodiumView
              teams={teams}
              questions={questions}
              roundLogs={roundLogs}
              quizTitle={activeQuizInfo?.title || 'ArenaQuiz'}
              sessionId={sessionId}
              onRestart={handleResetGame}
            />
          )}
        </Suspense>

            {/* Mobile Footer Credit (visible in lobby above MobileBottomNav) */}
            {!isPlaying && (
              <div className="sm:hidden mt-6 pt-4 border-t border-slate-800/80 text-center text-[11px] text-slate-400 space-y-1">
                <p>
                  Desenvolvido por <strong className="text-emerald-400">Higor Amaral</strong>
                </p>
                <p className="text-[10px] text-slate-500">
                  © {new Date().getFullYear()} ArenaQuiz • Todos os direitos reservados • Licença MIT
                </p>
              </div>
            )}
          </div>
        </main>

        {!isPlaying && (
          <RightKahootsSidebar
            currentUser={currentUser}
            activeShareCode={activeQuizInfo?.shareCode}
            refreshKey={quizzesRefreshKey}
            onLoadQuiz={(qs, title, shareCode) => handleSaveQuestions(qs, title, shareCode)}
            onOpenCreator={() => setIsCreatorModalOpen(true)}
            onOpenShareModal={() => setIsMyQuizzesModalOpen(true)}
            onOpenQuizAdmin={setManagingQuiz}
            mobileOpen={isMobileKahootsOpen}
            onMobileOpenChange={setIsMobileKahootsOpen}
          />
        )}
      </div>

      {/* Modals (Lazy Loaded) */}
      <Suspense fallback={null}>
        {isAdminModalOpen && (
          <AdminDashboard
            isOpen={isAdminModalOpen}
            onClose={() => setIsAdminModalOpen(false)}
            teams={teams}
            onUpdateTeam={handleUpdateTeam}
            onDeclareWinner={handleDeclareWinner}
            currentQuestionIndex={currentQuestionIndex}
            onSetQuestionIndex={idx => {
              setCurrentQuestionIndex(idx);
              setStage('question_intro');
            }}
            questions={questions}
            questionDuration={questionDuration}
            onSetQuestionDuration={setQuestionDuration}
            pointsPerCorrect={pointsPerCorrect}
            onSetPointsPerCorrect={setPointsPerCorrect}
            disputeMode={disputeMode}
            onSetDisputeMode={setDisputeMode}
            gameMode={gameMode}
            onSetGameMode={setGameMode}
            participationMode={participationMode}
            onSetParticipationMode={setParticipationMode}
            stage={stage}
            activeQuizTitle={activeQuizInfo?.title || 'ArenaQuiz Padrão'}
            activeQuizCode={activeQuizInfo?.shareCode}
            currentUserName={currentUser?.displayName}
            onAddTeam={handleAddTeam}
            onRemoveTeam={handleRemoveTeam}
            onGoToPodium={() => setStage('podium')}
            onGoToStage={setStage}
            onUpdateTeamName={handleUpdateTeamName}
            onUpdateAllTeams={handleUpdateAllTeams}
            onMoveParticipant={handleMoveParticipant}
            onOpenMyQuizzesModal={() => setIsMyQuizzesModalOpen(true)}
            onRestoreDefaultQuestions={handleRestoreDefaultQuestions}
            onShuffleQuestions={handleShuffleQuestions}
            onChangeRoomPin={handleChangeRoomPin}
            onAddParticipant={handleAddParticipant}
            onRemoveParticipant={handleRemoveParticipant}
            onResetGame={handleResetGame}
            sessionId={sessionId}
            isDbConnected={isDbConnected}
            roundLogs={roundLogs}
            onOpenCreatorModal={() => setIsCreatorModalOpen(true)}
            onLogout={handleAdminLogout}
          />
        )}

        {isAdminAuthOpen && (
          <AdminAuthModal
            isOpen={isAdminAuthOpen}
            onClose={() => setIsAdminAuthOpen(false)}
            onSuccess={handleAdminAuthSuccess}
          />
        )}

        {isCreatorModalOpen && (
          <KahootCreatorModal
            isOpen={isCreatorModalOpen}
            onClose={() => setIsCreatorModalOpen(false)}
            currentQuestions={questions}
            onSaveQuestions={handleSaveQuestions}
            currentUser={currentUser}
          />
        )}

        {isMyQuizzesModalOpen && (
          <MyQuizzesModal
            isOpen={isMyQuizzesModalOpen}
            onClose={() => {
              setIsMyQuizzesModalOpen(false);
              setQuizzesRefreshKey(prev => prev + 1);
            }}
            currentUser={currentUser}
            onLoadQuiz={(qs, title, shareCode) => handleSaveQuestions(qs, title, shareCode)}
            onOpenCreator={() => setIsCreatorModalOpen(true)}
            onOpenQuizAdmin={setManagingQuiz}
          />
        )}

        {managingQuiz && (
          <QuizAdminModal
            quiz={managingQuiz}
            onClose={() => setManagingQuiz(null)}
            isActiveInArena={activeQuizInfo?.shareCode === managingQuiz.shareCode}
            currentQuestionIndex={currentQuestionIndex}
            stage={stage}
            teams={teams}
            roundLogs={roundLogs}
            currentUser={currentUser}
            onLoadQuiz={(qs, title, shareCode) => handleSaveQuestions(qs, title, shareCode, managingQuiz.ownerUsername)}
            disputeMode={disputeMode}
            onSetDisputeMode={
              isAdmin || managingQuiz.ownerUsername.trim().toLowerCase() === currentUser.username.trim().toLowerCase()
                ? setDisputeMode
                : undefined
            }
          />
        )}

        {isProfileModalOpen && (
          <ProfileModal
            isOpen={isProfileModalOpen}
            onClose={() => setIsProfileModalOpen(false)}
            currentUser={currentUser}
            onProfileUpdated={handleProfileUpdated}
          />
        )}

        {isCommunityModalOpen && (
          <CommunityModal
            isOpen={isCommunityModalOpen}
            onClose={() => setIsCommunityModalOpen(false)}
            currentUser={currentUser}
            onLoadQuiz={(qs, title, shareCode) => handleSaveQuestions(qs, title, shareCode)}
            onOpenCreator={() => setIsCreatorModalOpen(true)}
            onQuizCloned={() => setQuizzesRefreshKey(prev => prev + 1)}
          />
        )}

        {isDynamicGuideOpen && (
          <DynamicGuideModal
            isOpen={isDynamicGuideOpen}
            onClose={() => setIsDynamicGuideOpen(false)}
          />
        )}

        {isRoomConfigOpen && (
          <RoomConfigModal
            isOpen={isRoomConfigOpen}
            onClose={() => setIsRoomConfigOpen(false)}
            sessionId={sessionId}
            canConfigureDispute={canConfigureDispute}
            hasAnyScore={teams.some(t => t.points > 0 || t.answersCorrect > 0 || t.answersWrong > 0 || t.candies > 0 || t.chocolates > 0)}
            onResetScores={handleResetScores}
            initialSettings={{
              participationMode,
              teamCount: Math.max(2, Math.min(6, teams.length)),
              gameMode,
              questionDuration,
              pointsPerCorrect,
              disputeMode,
            }}
            onApplySettings={handleApplyRoomSettings}
          />
        )}

        {isRemoteModalOpen && (
          <PlayerRemoteModal
            isOpen={isRemoteModalOpen}
            onClose={() => setIsRemoteModalOpen(false)}
            sessionId={sessionId}
            teams={teams}
            currentUser={currentUser}
            currentQuestion={currentQuestion}
            stage={stage}
          />
        )}
      </Suspense>

      {/* Footer (Desktop / Tablet) */}
      <footer className="hidden sm:flex w-full text-center px-6 py-2.5 bg-[#090d16]/90 backdrop-blur-xl border-t border-slate-800/80 text-[11px] text-slate-400 items-center justify-center flex-wrap gap-x-3 gap-y-1 shrink-0">
        <span>
          Desenvolvido por{' '}
          <a
            href="https://github.com/HigorAmaral/swot-kahoot"
            target="_blank"
            rel="noopener noreferrer"
            className="text-emerald-400 hover:text-emerald-300 font-bold hover:underline"
          >
            Higor Amaral
          </a>
        </span>
        <span className="text-slate-600">•</span>
        <span>© {new Date().getFullYear()} ArenaQuiz — Todos os direitos reservados</span>
        <span className="text-slate-600">•</span>
        <span>Licença MIT</span>
        {isAdmin && (
          <>
            <span className="text-slate-600">•</span>
            <button
              onClick={handleOpenAdmin}
              className="text-amber-400 hover:underline font-bold"
            >
              Acessar Painel ADM
            </button>
          </>
        )}
      </footer>

      {/* Mobile Bottom App Navigation (hidden during active quiz for maximum touch area) */}
      {!isPlaying && (
        <MobileBottomNav
          onGoHome={() => {
            setIsMobileKahootsOpen(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
            mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenCreatorModal={() => setIsCreatorModalOpen(true)}
          onOpenKahootsDrawer={() => setIsMobileKahootsOpen(true)}
          onOpenMyQuizzesModal={() => setIsMyQuizzesModalOpen(true)}
          onOpenCommunityModal={() => setIsCommunityModalOpen(true)}
          onOpenAdminModal={handleOpenAdmin}
          isAdmin={isAdmin}
        />
      )}
    </div>
  );
}

export default App;

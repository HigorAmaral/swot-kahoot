import { Team, Participant, RoundLog, UserAccount, SavedQuiz, Question } from '../types';

let cachedSeedQuizzes: SavedQuiz[] | null = null;
async function getCommunitySeedQuizzes(): Promise<SavedQuiz[]> {
  if (cachedSeedQuizzes) return cachedSeedQuizzes;
  const mod = await import('../data/communityQuizzes');
  cachedSeedQuizzes = mod.communitySeedQuizzes;
  return cachedSeedQuizzes;
}

export const SESSION_KEY = 'swot_session_id';
const LOCAL_TEAMS_KEY = 'swot_local_teams';
const AUTH_TOKEN_KEY = 'arenaquiz_auth_token';
const SEED_STATS_KEY = 'arenaquiz_seed_stats';

function getSeedStats(): Record<string, { likes: number; plays: number }> {
  try {
    const raw = localStorage.getItem(SEED_STATS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveSeedStats(stats: Record<string, { likes: number; plays: number }>) {
  try {
    localStorage.setItem(SEED_STATS_KEY, JSON.stringify(stats));
  } catch {}
}

function saveAuthToken(token?: string) {
  if (typeof window === 'undefined' || !token) return;
  try {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
  } catch {
    // ignore storage quota errors
  }
}

function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

function notifySyncTabs() {
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel('arenaquiz_sync');
      ch.postMessage({ type: 'sync', ts: Date.now() });
      ch.close();
    } catch {
      // ignore
    }
  }
}

export function getSessionId(): string {
  if (typeof window === 'undefined') return 'sala-principal';
  const params = new URLSearchParams(window.location.search);
  const paramSession = params.get('sala') || params.get('session') || params.get('pin');
  if (paramSession && paramSession.trim()) {
    const clean = paramSession.trim();
    localStorage.setItem(SESSION_KEY, clean);
    return clean;
  }
  const stored = localStorage.getItem(SESSION_KEY);
  if (stored && stored.trim()) {
    return stored.trim();
  }
  localStorage.setItem(SESSION_KEY, 'sala-principal');
  return 'sala-principal';
}

export function setSessionId(pin: string): string {
  const clean = pin.trim() || 'sala-principal';
  if (typeof window !== 'undefined') {
    localStorage.setItem(SESSION_KEY, clean);
  }
  return clean;
}

export function generateRoomPin(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export class DatabaseService {
  private isConnected: boolean = true;
  private lastSyncTime: Date = new Date();

  public getStatus() {
    return {
      connected: this.isConnected,
      lastSync: this.lastSyncTime,
    };
  }

  // Fetch full state
  async loadState(sessionId: string): Promise<{
    session?: any;
    teams?: any[];
    participants?: Participant[];
    logs?: any[];
  } | null> {
    try {
      const res = await fetch(`/api/db?session_id=${sessionId}`);
      if (!res.ok) throw new Error('API offline');
      const data = await res.json();
      this.isConnected = true;
      this.lastSyncTime = new Date();

      // Normalize participants so name and teamId are guaranteed
      if (Array.isArray(data.participants)) {
        data.participants = data.participants.map((p: any) => ({
          id: String(p.id),
          name: p.name || p.user_name || 'Aluno',
          avatar: p.avatar || '👨‍💻',
          teamId: Number(p.teamId || p.team_id || 1),
          joinedAt: p.joinedAt || p.joined_at || new Date().toISOString(),
          isRepresentative: Boolean(p.is_active_representative || p.isRepresentative),
        }));
      }

      return data;
    } catch {
      this.isConnected = false;
      return null;
    }
  }

  // Initialize session and register/fetch room creator
  async initSession(
    sessionId: string,
    title: string = 'Sessão ArenaQuiz',
    hostUsername?: string,
    hostName?: string,
    claimHost: boolean = false
  ): Promise<{ hostUsername?: string; hostName?: string } | null> {
    const localKey = `arenaquiz_room_host_${sessionId}`;
    try {
      if (claimHost && hostUsername) {
        localStorage.setItem(localKey, JSON.stringify({ username: hostUsername, displayName: hostName || hostUsername }));
      }
    } catch {}

    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'init_session',
          sessionId,
          title,
          hostUsername,
          hostName,
          claimHost,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const s = data.session;
        if (s?.host_username) {
          const info = { username: s.host_username, displayName: s.host_name || s.host_username };
          try {
            localStorage.setItem(localKey, JSON.stringify(info));
          } catch {}
          return { hostUsername: info.username, hostName: info.displayName };
        }
      }
    } catch {}

    try {
      const cached = localStorage.getItem(localKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        return { hostUsername: parsed.username, hostName: parsed.displayName };
      }
    } catch {}
    return hostUsername ? { hostUsername, hostName: hostName || hostUsername } : null;
  }

  // Start game as room creator (syncs stage to DB so all teams start together)
  async startGame(
    sessionId: string,
    username?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'start_game',
          sessionId,
          username,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Apenas o criador da sala pode iniciar o jogo.' };
      }
      return { success: true };
    } catch {
      return { success: true };
    }
  }

  // Update session stage in DB (e.g., returning to intro)
  async setStage(sessionId: string, stage: string): Promise<void> {
    try {
      await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_stage', sessionId, stage }),
      });
    } catch {}
  }

  // Reset team scores & round logs in DB while keeping participants and host
  async resetScores(sessionId: string): Promise<void> {
    try {
      await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_scores', sessionId }),
      });
    } catch {}
  }

  // Add participant to a team
  async addParticipant(sessionId: string, teamId: number, userName: string, avatar: string = '👨‍💻'): Promise<Participant> {
    const localPart: Participant = {
      id: 'p_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
      name: userName,
      avatar,
      teamId,
      joinedAt: new Date().toISOString(),
    };

    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_participant',
          sessionId,
          teamId,
          userName,
          avatar
        }),
      });
      if (res.ok) {
        const data = await res.json();
        this.isConnected = true;
        if (data.participant?.id) {
          localPart.id = String(data.participant.id);
        }
      }
    } catch {
      this.isConnected = false;
    }

    return localPart;
  }

  // Remove participant
  async removeParticipant(sessionId: string, participantId: string, userName: string) {
    try {
      await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'remove_participant',
          sessionId,
          participantId: isNaN(Number(participantId)) ? undefined : Number(participantId),
          userName
        }),
      });
      this.isConnected = true;
    } catch {
      this.isConnected = false;
    }
  }

  // Sync teams state
  async syncTeams(sessionId: string, teams: Team[]) {
    try {
      localStorage.setItem(LOCAL_TEAMS_KEY, JSON.stringify(teams));
    } catch {}

    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_teams',
          sessionId,
          teams: teams.map(t => ({
            id: t.id,
            name: t.name,
            color: t.color,
            points: t.points,
            candies: t.candies,
            chocolates: t.chocolates,
            answersCorrect: t.answersCorrect,
            answersWrong: t.answersWrong,
            isWinner: t.isWinner,
          }))
        }),
      });
      if (res.ok) {
        this.isConnected = true;
        this.lastSyncTime = new Date();
      }
    } catch {
      this.isConnected = false;
    }
  }

  // Admin declares winner in database
  async declareWinner(sessionId: string, winnerTeamId: number) {
    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'declare_winner',
          sessionId,
          winnerTeamId
        }),
      });
      if (res.ok) this.isConnected = true;
    } catch {
      this.isConnected = false;
    }
  }

  // Log round
  async logRound(sessionId: string, log: Omit<RoundLog, 'id' | 'timestamp'>) {
    try {
      await fetch('/api/db', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          action: 'log_round',
          sessionId,
          questionId: log.questionId,
          answeringTeamId: log.answeringTeamId,
          disputeWinnerTeamId: log.disputeWinnerTeamId,
          disputeMode: log.disputeMode,
          isPassed: log.isPassed,
          selectedIndex: log.selectedOptionIndex,
          isCorrect: log.isCorrect,
          pointsAwarded: log.pointsAwarded,
        }),
      });
      this.isConnected = true;
      notifySyncTabs();
    } catch {
      this.isConnected = false;
    }
  }

  // Reset Game
  async resetGame(sessionId: string) {
    try {
      await fetch('/api/db', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          action: 'reset_game',
          sessionId,
        }),
      });
      this.isConnected = true;
      notifySyncTabs();
    } catch {
      this.isConnected = false;
    }
  }

  // Register User
  async registerUser(username: string, displayName: string, password: string, avatar: string, email?: string): Promise<{ success: boolean; user?: UserAccount; error?: string }> {
    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register_user',
          username,
          displayName,
          password,
          avatar,
          email: email || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao criar conta' };
      saveAuthToken(data.token);
      this.isConnected = true;
      return { success: true, user: data.user };
    } catch {
      return { success: false, error: 'Erro de conexão com o servidor.' };
    }
  }

  // Login User
  async loginUser(username: string, password: string): Promise<{ success: boolean; user?: UserAccount; error?: string }> {
    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'login_user',
          username,
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Usuário ou senha inválidos' };
      saveAuthToken(data.token);
      this.isConnected = true;
      return { success: true, user: data.user };
    } catch {
      return { success: false, error: 'Erro de conexão com o servidor.' };
    }
  }

  // Save Quiz (creates shareCode or updates existing)
  async saveQuiz(ownerUsername: string, ownerName: string, title: string, questions: Question[], shareCode?: string): Promise<{ success: boolean; quiz?: SavedQuiz; error?: string }> {
    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_quiz',
          ownerUsername,
          ownerName,
          title,
          questions,
          shareCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao salvar quiz' };
      this.isConnected = true;
      return { success: true, quiz: data.quiz };
    } catch {
      return { success: false, error: 'Erro de conexão com o servidor.' };
    }
  }

  // Get User's own quizzes and received quizzes
  async getMyQuizzes(username: string): Promise<{ myQuizzes: SavedQuiz[]; receivedQuizzes: SavedQuiz[] }> {
    try {
      const res = await fetch(`/api/db?type=my_quizzes&username=${encodeURIComponent(username)}`);
      if (!res.ok) return { myQuizzes: [], receivedQuizzes: [] };
      const data = await res.json();
      return {
        myQuizzes: data.myQuizzes || [],
        receivedQuizzes: data.receivedQuizzes || [],
      };
    } catch {
      return { myQuizzes: [], receivedQuizzes: [] };
    }
  }

  // Get Public Community Quizzes (DB + 30 built-in tech & programming quizzes)
  async getCommunityQuizzes(search?: string, category?: string): Promise<SavedQuiz[]> {
    let dbQuizzes: SavedQuiz[] = [];
    try {
      const params = new URLSearchParams({ type: 'community_quizzes' });
      if (search?.trim()) params.set('q', search.trim());
      if (category && category !== 'Todos') params.set('category', category);
      const res = await fetch(`/api/db?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        dbQuizzes = data.quizzes || [];
      }
    } catch {
      // Fallback to built-in community quizzes when offline
    }

    const stats = getSeedStats();
    const term = search?.trim().toLowerCase() || '';
    const existingCodes = new Set(dbQuizzes.map(q => q.shareCode));

    const seedQuizzes = await getCommunitySeedQuizzes();
    const filteredSeeds = seedQuizzes
      .filter(q => !existingCodes.has(q.shareCode))
      .map(q => {
        const extra = stats[q.shareCode];
        return {
          ...q,
          likesCount: (q.likesCount || 0) + (extra?.likes || 0),
          playsCount: (q.playsCount || 0) + (extra?.plays || 0),
        };
      })
      .filter(q => {
        if (category && category !== 'Todos' && (q.category || 'Geral') !== category) {
          return false;
        }
        if (!term) return true;
        return (
          q.title.toLowerCase().includes(term) ||
          q.ownerName.toLowerCase().includes(term) ||
          q.ownerUsername.toLowerCase().includes(term) ||
          q.shareCode.toLowerCase().includes(term) ||
          (q.category || '').toLowerCase().includes(term)
        );
      });

    return [...dbQuizzes, ...filteredSeeds].sort(
      (a, b) => (b.likesCount || 0) - (a.likesCount || 0)
    );
  }

  // Publish or unpublish a quiz in Community
  async toggleQuizPublic(
    shareCode: string,
    ownerUsername: string,
    isPublic: boolean,
    category?: string
  ): Promise<{ success: boolean; isPublic?: boolean; category?: string; error?: string }> {
    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle_quiz_public',
          shareCode,
          ownerUsername,
          isPublic,
          category,
        }),
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar visibilidade' };
      return { success: true, isPublic: data.isPublic, category: data.category };
    } catch {
      return { success: false, error: 'Erro de conexão com o servidor.' };
    }
  }

  // Like a Community Quiz
  async likeCommunityQuiz(shareCode: string): Promise<{ success: boolean; likesCount?: number }> {
    const seed = (await getCommunitySeedQuizzes()).find(q => q.shareCode === shareCode);
    if (seed) {
      const stats = getSeedStats();
      const cur = stats[shareCode] || { likes: 0, plays: 0 };
      cur.likes += 1;
      stats[shareCode] = cur;
      saveSeedStats(stats);
      return { success: true, likesCount: (seed.likesCount || 0) + cur.likes };
    }

    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'like_community_quiz', shareCode }),
      });
      if (!res.ok) return { success: false };
      const data = await res.json();
      return { success: true, likesCount: data.likesCount };
    } catch {
      return { success: false };
    }
  }

  // Increment Community Quiz play count
  async incrementQuizPlay(shareCode: string): Promise<void> {
    const seed = (await getCommunitySeedQuizzes()).find(q => q.shareCode === shareCode);
    if (seed) {
      const stats = getSeedStats();
      const cur = stats[shareCode] || { likes: 0, plays: 0 };
      cur.plays += 1;
      stats[shareCode] = cur;
      saveSeedStats(stats);
      return;
    }

    try {
      await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'increment_quiz_play', shareCode }),
      });
    } catch {}
  }

  // Clone a Community Quiz into user's own library
  async cloneCommunityQuiz(
    shareCode: string,
    username: string,
    displayName: string
  ): Promise<{ success: boolean; quiz?: SavedQuiz; error?: string }> {
    const seed = (await getCommunitySeedQuizzes()).find(q => q.shareCode === shareCode);
    if (seed) {
      return this.saveQuiz(username, displayName, `${seed.title} (Cópia)`, seed.questions);
    }

    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'clone_community_quiz',
          shareCode,
          username,
          displayName,
        }),
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao salvar quiz na sua conta' };
      return { success: true, quiz: data.quiz };
    } catch {
      return { success: false, error: 'Erro de conexão com o servidor.' };
    }
  }

  // Get Shared Quiz by Code
  async getQuizByCode(code: string): Promise<{ success: boolean; quiz?: SavedQuiz; error?: string }> {
    const cleanCode = code.trim().toUpperCase().replace(/^.*QUIZ=/i, '');
    const seed = (await getCommunitySeedQuizzes()).find(q => q.shareCode === cleanCode);

    try {
      const res = await fetch(`/api/db?type=quiz&code=${encodeURIComponent(cleanCode)}`);
      const data = await res.json();
      if (res.ok && data.quiz) return { success: true, quiz: data.quiz };
      if (seed) return { success: true, quiz: seed };
      return { success: false, error: data.error || 'Quiz não encontrado' };
    } catch {
      if (seed) return { success: true, quiz: seed };
      return { success: false, error: 'Erro de conexão com o servidor.' };
    }
  }

  // Search users in DB for autocomplete suggestions
  async searchUsers(
    query: string,
    excludeUsername?: string
  ): Promise<Array<{ username: string; displayName: string; avatar: string }>> {
    const clean = query.trim().replace(/^@/, '');
    if (!clean) return [];
    try {
      const params = new URLSearchParams({
        type: 'search_users',
        q: clean,
        exclude: excludeUsername || '',
      });
      const res = await fetch(`/api/db?${params.toString()}`);
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data.users) ? data.users : [];
    } catch {
      return [];
    }
  }

  // Send Quiz directly to another user
  async sendQuizToUser(shareCode: string, senderUsername: string, recipientUsername: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_quiz_to_user',
          shareCode,
          senderUsername,
          recipientUsername,
        }),
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Não foi possível enviar o quiz' };
      return { success: true };
    } catch {
      return { success: false, error: 'Erro de conexão com o servidor.' };
    }
  }

  // Delete Quiz
  async deleteQuiz(shareCode: string, ownerUsername: string): Promise<boolean> {
    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_quiz',
          shareCode,
          ownerUsername,
        }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  // Update User Profile
  async updateProfile(username: string, displayName: string, avatar: string, newPassword?: string): Promise<{ success: boolean; user?: UserAccount; error?: string }> {
    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_profile',
          username,
          displayName,
          avatar,
          newPassword: newPassword || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao atualizar perfil' };
      this.isConnected = true;
      return { success: true, user: data.user };
    } catch {
      return { success: false, error: 'Erro de conexão com o servidor.' };
    }
  }

  // Send Quiz to Email
  async sendQuizToEmail(
    shareCode: string,
    senderUsername: string,
    recipientEmail: string,
    senderName?: string
  ): Promise<{ success: boolean; emailSent?: boolean; needsEmailConfig?: boolean; emailError?: string; error?: string }> {
    try {
      const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://swot-kahoot.vercel.app';
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_quiz_to_email',
          shareCode,
          senderUsername,
          senderName: senderName || senderUsername,
          recipientEmail,
          originUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao enviar por e-mail' };
      return {
        success: true,
        emailSent: data.emailSent,
        needsEmailConfig: data.needsEmailConfig,
        emailError: data.emailError,
      };
    } catch {
      return { success: false, error: 'Erro de conexão com o servidor.' };
    }
  }

  // Request password reset code by email
  async requestPasswordReset(
    identifier: string
  ): Promise<{ success: boolean; username?: string; maskedEmail?: string; error?: string }> {
    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request_password_reset',
          identifier: identifier.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao solicitar recuperação.' };
      return { success: true, username: data.username, maskedEmail: data.maskedEmail };
    } catch {
      return { success: false, error: 'Erro de conexão com o servidor.' };
    }
  }

  // Confirm password reset code and set new password
  async confirmPasswordReset(
    identifier: string,
    code: string,
    newPassword: string
  ): Promise<{ success: boolean; username?: string; error?: string }> {
    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'confirm_password_reset',
          identifier: identifier.trim(),
          code: code.trim(),
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Código inválido ou expirado.' };
      return { success: true, username: data.username };
    } catch {
      return { success: false, error: 'Erro de conexão com o servidor.' };
    }
  }

  // Get per-Kahoot admin stats and sharing details
  async getQuizStats(shareCode: string): Promise<{
    success: boolean;
    stats?: {
      shareCode: string;
      title: string;
      ownerUsername: string;
      ownerName: string;
      questionCount: number;
      createdAt: string;
      updatedAt: string;
      userShares: Array<{ recipientUsername: string; senderUsername: string; createdAt: string }>;
      emailInvites: Array<{ recipientEmail: string; senderUsername: string; createdAt: string }>;
      runs: Array<{
        sessionId: string;
        playerUsername: string;
        playerName: string;
        playerAvatar: string;
        status: 'playing' | 'finished';
        currentQuestion: number;
        totalQuestions: number;
        winnerTeamName: string | null;
        winnerPoints: number;
        winnerMembers: string;
        startedAt: string;
        updatedAt: string;
      }>;
    };
    error?: string;
  }> {
    try {
      const res = await fetch(`/api/db?type=quiz_stats&shareCode=${encodeURIComponent(shareCode)}`);
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || 'Erro ao carregar status do Kahoot.' };
      return { success: true, stats: data.stats };
    } catch {
      return { success: false, error: 'Erro de conexão com o servidor.' };
    }
  }

  // Report live quiz run progress and winner to DB
  async reportQuizRun(params: {
    shareCode: string;
    sessionId: string;
    playerUsername: string;
    playerName: string;
    playerAvatar: string;
    status: 'playing' | 'finished';
    currentQuestion: number;
    totalQuestions: number;
    winnerTeamName?: string;
    winnerPoints?: number;
    winnerMembers?: string;
  }): Promise<void> {
    try {
      await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upsert_quiz_run',
          ...params,
        }),
      });
    } catch {
      // silent background tracking
    }
  }
}

export const dbService = new DatabaseService();

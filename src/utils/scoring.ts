import type { Team } from '../types';

export interface ScoreCalculationInput {
  isCorrect: boolean;
  pointsPerCorrect: number;
  timeLeft: number;
  questionDuration: number;
  currentStreak: number;
  isFinalDouble?: boolean;
  usedDoublePoints?: boolean;
  usedShield?: boolean;
}

export interface ScoreBreakdown {
  basePoints: number;
  speedBonus: number;
  streakBonus: number;
  multiplier: number;
  totalPoints: number;
  nextStreak: number;
  shieldProtected: boolean;
}

export interface TeamStandingDelta {
  rank: number;
  previousRank: number | null;
  /** Positive means moved UP in rank (e.g. from 3rd to 1st => +2) */
  rankDelta: number;
  pointsGained: number;
}

export const MAX_SPEED_BONUS = 500;
export const MAX_STREAK_BONUS = 400;

/**
 * Computes the live Kahoot-style speed bonus (0..500 pts) proportionally to remaining time.
 */
export function calculateSpeedBonus(timeLeft: number, questionDuration: number): number {
  const safeDuration = Math.max(1, questionDuration || 30);
  const clampedTime = Math.max(0, Math.min(timeLeft, safeDuration));
  return Math.round((clampedTime / safeDuration) * MAX_SPEED_BONUS);
}

/**
 * Computes the full score breakdown for an answered question.
 */
export function calculateRoundScore(input: ScoreCalculationInput): ScoreBreakdown {
  const {
    isCorrect,
    pointsPerCorrect,
    timeLeft,
    questionDuration,
    currentStreak,
    isFinalDouble = false,
    usedDoublePoints = false,
    usedShield = false,
  } = input;

  const safeStreak = Math.max(0, currentStreak || 0);
  const multiplier = (isFinalDouble ? 2 : 1) * (usedDoublePoints ? 2 : 1);

  if (!isCorrect) {
    const shieldProtected = Boolean(usedShield && safeStreak > 0);
    return {
      basePoints: 0,
      speedBonus: 0,
      streakBonus: 0,
      multiplier,
      totalPoints: 0,
      nextStreak: shieldProtected ? safeStreak : 0,
      shieldProtected,
    };
  }

  const basePoints = Math.max(0, pointsPerCorrect);
  const speedBonus = calculateSpeedBonus(timeLeft, questionDuration);
  const nextStreak = safeStreak + 1;
  const streakBonus = nextStreak >= 2 ? Math.min(MAX_STREAK_BONUS, (nextStreak - 1) * 100) : 0;
  const totalPoints = (basePoints + speedBonus + streakBonus) * multiplier;

  return {
    basePoints,
    speedBonus,
    streakBonus,
    multiplier,
    totalPoints,
    nextStreak,
    shieldProtected: false,
  };
}

/**
 * Sorts teams by points (desc), then total prizes (desc), then correct answers (desc).
 */
export function sortTeamsByStanding(teams: Team[]): Team[] {
  return [...teams].sort(
    (a, b) =>
      b.points - a.points ||
      (b.candies + b.chocolates) - (a.candies + a.chocolates) ||
      b.answersCorrect - a.answersCorrect
  );
}

/**
 * Computes rank changes and points gained per team compared to a previous snapshot.
 */
export function computeStandingDeltas(
  previousTeams: Team[] | null,
  currentTeams: Team[]
): Record<number, TeamStandingDelta> {
  const sortedCurrent = sortTeamsByStanding(currentTeams);
  const sortedPrev = previousTeams ? sortTeamsByStanding(previousTeams) : null;

  const prevRankMap = new Map<number, number>();
  const prevPointsMap = new Map<number, number>();
  if (sortedPrev) {
    sortedPrev.forEach((t, idx) => {
      prevRankMap.set(t.id, idx + 1);
      prevPointsMap.set(t.id, t.points);
    });
  }

  const result: Record<number, TeamStandingDelta> = {};
  sortedCurrent.forEach((team, idx) => {
    const rank = idx + 1;
    const previousRank = prevRankMap.has(team.id) ? prevRankMap.get(team.id)! : null;
    const prevPoints = prevPointsMap.has(team.id) ? prevPointsMap.get(team.id)! : team.points;
    result[team.id] = {
      rank,
      previousRank,
      rankDelta: previousRank !== null ? previousRank - rank : 0,
      pointsGained: Math.max(0, team.points - prevPoints),
    };
  });

  return result;
}

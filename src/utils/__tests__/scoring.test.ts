import { describe, it, expect } from 'vitest';
import {
  calculateSpeedBonus,
  calculateRoundScore,
  computeStandingDeltas,
  sortTeamsByStanding,
} from '../scoring';
import type { Team } from '../../types';

const makeTeam = (id: number, points: number, candies = 0, answersCorrect = 0): Team => ({
  id,
  name: `Grupo ${id}`,
  color: '#10b981',
  bgClass: 'bg-kahoot-green',
  borderClass: 'border-kahoot-green',
  textClass: 'text-kahoot-green',
  glowClass: 'shadow-neon-green',
  points,
  candies,
  chocolates: 0,
  answersCorrect,
  answersWrong: 0,
  participants: [],
});

describe('scoring utilities', () => {
  it('calculates proportional speed bonus clamped between 0 and 500', () => {
    expect(calculateSpeedBonus(30, 30)).toBe(500);
    expect(calculateSpeedBonus(15, 30)).toBe(250);
    expect(calculateSpeedBonus(0, 30)).toBe(0);
    expect(calculateSpeedBonus(45, 30)).toBe(500);
    expect(calculateSpeedBonus(-5, 30)).toBe(0);
  });

  it('calculates full breakdown with streak and multipliers', () => {
    const res = calculateRoundScore({
      isCorrect: true,
      pointsPerCorrect: 1000,
      timeLeft: 15,
      questionDuration: 30,
      currentStreak: 2,
      isFinalDouble: true,
      usedDoublePoints: true,
    });

    expect(res.basePoints).toBe(1000);
    expect(res.speedBonus).toBe(250);
    expect(res.nextStreak).toBe(3);
    expect(res.streakBonus).toBe(200);
    expect(res.multiplier).toBe(4);
    expect(res.totalPoints).toBe((1000 + 250 + 200) * 4);
    expect(res.shieldProtected).toBe(false);
  });

  it('preserves streak when shield power-up is used on a wrong answer', () => {
    const protectedRes = calculateRoundScore({
      isCorrect: false,
      pointsPerCorrect: 1000,
      timeLeft: 10,
      questionDuration: 30,
      currentStreak: 3,
      usedShield: true,
    });
    expect(protectedRes.totalPoints).toBe(0);
    expect(protectedRes.nextStreak).toBe(3);
    expect(protectedRes.shieldProtected).toBe(true);

    const unprotectedRes = calculateRoundScore({
      isCorrect: false,
      pointsPerCorrect: 1000,
      timeLeft: 10,
      questionDuration: 30,
      currentStreak: 3,
      usedShield: false,
    });
    expect(unprotectedRes.nextStreak).toBe(0);
    expect(unprotectedRes.shieldProtected).toBe(false);
  });

  it('computes rank deltas and points gained accurately', () => {
    const prev = [makeTeam(1, 2000), makeTeam(2, 1000), makeTeam(3, 500)];
    const curr = [makeTeam(1, 2000), makeTeam(2, 2400), makeTeam(3, 500)];

    const sorted = sortTeamsByStanding(curr);
    expect(sorted[0].id).toBe(2);

    const deltas = computeStandingDeltas(prev, curr);
    expect(deltas[2]).toEqual({ rank: 1, previousRank: 2, rankDelta: 1, pointsGained: 1400 });
    expect(deltas[1]).toEqual({ rank: 2, previousRank: 1, rankDelta: -1, pointsGained: 0 });
    expect(deltas[3]).toEqual({ rank: 3, previousRank: 3, rankDelta: 0, pointsGained: 0 });
  });
});

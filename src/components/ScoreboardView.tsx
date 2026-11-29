import React, { useEffect, useMemo } from 'react';
import { Team } from '../types';
import { sortTeamsByStanding, computeStandingDeltas } from '../utils/scoring';
import { Trophy, ArrowRight, Flame, Award, Medal, Gift, Users, TrendingUp, TrendingDown } from 'lucide-react';
import { MascotDetail } from './ArenaMascot';

interface Props {
  teams: Team[];
  previousTeams?: Team[] | null;
  questionNumber: number;
  totalQuestions: number;
  onNextQuestion: () => void;
}

export const ScoreboardView: React.FC<Props> = ({
  teams,
  previousTeams = null,
  questionNumber,
  totalQuestions,
  onNextQuestion,
}) => {
  const sorted = useMemo(() => sortTeamsByStanding(teams), [teams]);
  const deltas = useMemo(() => computeStandingDeltas(previousTeams, teams), [previousTeams, teams]);
  const maxPoints = Math.max(...sorted.map(t => t.points), 1000);

  // Presenter PC Keyboard shortcuts: Enter, Space, or ArrowRight to advance
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
        e.preventDefault();
        onNextQuestion();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onNextQuestion]);

  return (
    <div className="flex flex-col items-center justify-center min-h-[calc(100dvh-128px)] w-full max-w-5xl mx-auto p-2.5 sm:p-4 lg:p-6 animate-fade-in">
      <div className="text-center mb-4 sm:mb-6 flex flex-col items-center">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs sm:text-sm font-extrabold uppercase tracking-wider mb-2.5 shadow-lg">
          <Trophy className="w-4 h-4 text-yellow-400" />
          Placar Geral da Sala • Rodada {questionNumber} de {totalQuestions}
        </div>
        <h2 className="text-2xl sm:text-3xl md:text-5xl font-black text-white tracking-tight drop-shadow-md">
          Classificação das Equipes
        </h2>
        <div className="mt-2 -mb-3 z-20">
          <MascotDetail
            variant="peeking"
            size="md"
            mood="happy"
            label={sorted[0] ? `${sorted[0].name} na liderança!` : 'Disputa acirrada!'}
          />
        </div>
      </div>

      {/* Leaderboard Stack */}
      <div className="w-full flex flex-col gap-3 sm:gap-3.5 lg:gap-4 mb-6 sm:mb-8">
        {sorted.map((team, idx) => {
          const rank = idx + 1;
          const percentage = Math.max(12, (team.points / maxPoints) * 100);
          const delta = deltas[team.id];
          const totalAnswered = team.answersCorrect + team.answersWrong;
          const accuracy = totalAnswered > 0 ? Math.round((team.answersCorrect / totalAnswered) * 100) : null;

          return (
            <div
              key={team.id}
              className={`relative overflow-hidden rounded-2xl lg:rounded-3xl bg-slate-900/90 border-2 shadow-xl p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 transition-all hover:scale-[1.01] ${
                rank === 1 ? 'border-yellow-400/60 shadow-yellow-500/10' : 'border-slate-800'
              }`}
            >
              {/* Animated Progress Bar fill */}
              <div
                className={`absolute inset-y-0 left-0 opacity-25 ${team.bgClass} transition-all duration-1000`}
                style={{ width: `${percentage}%` }}
              />

              {/* Left Info: Rank, Rank Delta, Team Name */}
              <div className="relative z-10 flex items-center gap-3 sm:gap-4 min-w-0">
                <div className="flex flex-col items-center gap-1 shrink-0">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-lg shadow-md ${
                    rank === 1
                      ? 'bg-yellow-400 text-slate-950 ring-2 ring-yellow-300'
                      : rank === 2
                      ? 'bg-slate-300 text-slate-900'
                      : rank === 3
                      ? 'bg-amber-700 text-white'
                      : 'bg-slate-700 text-slate-300'
                  }`}>
                    {rank === 1 ? <Trophy className="w-5 h-5" /> : rank === 2 ? <Medal className="w-5 h-5" /> : rank === 3 ? <Award className="w-5 h-5" /> : rank}
                  </div>
                  {delta && delta.rankDelta !== 0 && (
                    <span
                      className={`inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                        delta.rankDelta > 0
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {delta.rankDelta > 0 ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
                      {delta.rankDelta > 0 ? `+${delta.rankDelta}` : delta.rankDelta}
                    </span>
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <span className="font-extrabold text-white text-base sm:text-lg md:text-xl truncate max-w-[200px] sm:max-w-none">
                      {team.name}
                    </span>
                    {rank === 1 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase bg-yellow-400 text-slate-950 animate-pulse">
                        <Flame className="w-3 h-3 fill-current text-red-600" /> Líder
                      </span>
                    )}
                    {(team.streak || 0) >= 2 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase bg-orange-500/25 border border-orange-400/50 text-orange-300">
                        <Flame className="w-3 h-3" /> Combo x{team.streak}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400 mt-0.5 font-medium">
                    <span>Acertos: <strong className="text-slate-200">{team.answersCorrect}</strong></span>
                    {accuracy !== null && (
                      <>
                        <span>•</span>
                        <span className="text-cyan-300 font-bold">{accuracy}% precisão</span>
                      </>
                    )}
                    <span>•</span>
                    <span className="inline-flex items-center gap-1 text-pink-300"><Gift className="w-3 h-3" /> {team.candies}</span>
                    <span className="inline-flex items-center gap-1 text-amber-300"><Award className="w-3 h-3" /> {team.chocolates}</span>
                    {team.participants.length > 0 && (
                      <>
                        <span className="hidden sm:inline">•</span>
                        <span className="hidden sm:inline-flex items-center gap-1 text-slate-300 truncate max-w-[180px] sm:max-w-[220px]">
                          <Users className="w-3 h-3 shrink-0" /> {team.participants.map(p => p.name).join(', ')}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Info: Points & Round Gain */}
              <div className="relative z-10 flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-1.5 pl-13 sm:pl-0 shrink-0">
                <div className="font-mono text-2xl md:text-3xl font-black text-white">
                  {team.points.toLocaleString('pt-BR')} <span className="text-xs font-bold text-slate-400">pts</span>
                </div>
                {delta && delta.pointsGained > 0 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-xs font-black animate-score-pop">
                    +{delta.pointsGained.toLocaleString('pt-BR')} pts
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Advance to next */}
      <button
        onClick={onNextQuestion}
        className="w-full sm:w-auto justify-center px-6 sm:px-10 py-3.5 sm:py-4 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:brightness-110 text-slate-950 font-black text-base sm:text-xl shadow-2xl flex items-center gap-3 transform transition active:scale-95"
      >
        <span>
          {questionNumber < totalQuestions ? `Ir para a Pergunta #${questionNumber + 1}` : 'Ver o Pódio Final!'}
        </span>
        <ArrowRight className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
      </button>
      <p className="hidden md:block mt-3 text-[11px] text-slate-400 font-semibold">
        Atalho no PC: pressione <strong className="text-slate-200">Espaço</strong>, <strong className="text-slate-200">Enter</strong> ou <strong className="text-slate-200">→</strong> para continuar
      </p>
    </div>
  );
};


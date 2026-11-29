import React, { useEffect, useRef, useState } from 'react';
import { Question } from '../data/questions';
import { Team, GamePlayMode } from '../types';
import { sound } from '../utils/sound';
import type { ScoreBreakdown } from '../utils/scoring';
import { CheckCircle2, XCircle, Award, ArrowRight, HelpCircle, Gift, Zap, Flame, Shield } from 'lucide-react';
import { MascotDetail } from './ArenaMascot';

interface Props {
  question: Question;
  selectedIndex: number; // -1 for timeout
  pointsAwarded?: number;
  scoreBreakdown?: ScoreBreakdown | null;
  answeringTeam: Team;
  disputeWinnerTeam: Team;
  isPassed: boolean;
  gameMode?: GamePlayMode;
  onAwardBrinde: (teamId: number, type: 'candy' | 'chocolate') => void;
  onContinue: () => void;
  onReassignAnswer: (newTeamId: number, isCorrect: boolean) => void;
  allTeams: Team[];
}

export const VerdictView: React.FC<Props> = ({
  question,
  selectedIndex,
  pointsAwarded,
  scoreBreakdown,
  answeringTeam,
  disputeWinnerTeam,
  isPassed,
  gameMode = 'turno',
  onAwardBrinde,
  onContinue,
  onReassignAnswer,
  allTeams
}) => {
  const isCorrect = selectedIndex === question.correctIndex;
  const isTimeout = selectedIndex === -1;
  const [brindeAwarded, setBrindeAwarded] = useState<'candy' | 'chocolate' | null>(isCorrect ? 'candy' : null);
  const [extraCount, setExtraCount] = useState(0);
  const [awardedExtraIds, setAwardedExtraIds] = useState<number[]>([]);
  const hasPlayedRef = useRef(false);

  useEffect(() => {
    if (hasPlayedRef.current) return;
    hasPlayedRef.current = true;

    if (isCorrect) {
      sound.playCorrect();
    } else {
      sound.playWrong();
    }
  }, [isCorrect]);

  const handleManualBrinde = (type: 'candy' | 'chocolate') => {
    setBrindeAwarded(type);
    setExtraCount(prev => prev + 1);
    sound.playCandyChime();
    onAwardBrinde(answeringTeam.id, type);
  };

  // Presenter PC Keyboard shortcuts: Enter, Space, or ArrowRight to continue
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
        e.preventDefault();
        onContinue();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onContinue]);

  const totalPointsShown = scoreBreakdown?.totalPoints ?? pointsAwarded ?? 0;

  return (
    <div className="flex flex-col items-center justify-center min-h-[calc(100dvh-128px)] w-full max-w-6xl mx-auto p-2.5 sm:p-5 lg:p-6 animate-fade-in">
      {/* Result Banner */}
      <div className={`w-full p-4 sm:p-6 md:p-8 rounded-2xl sm:rounded-3xl border-2 text-center shadow-2xl mb-5 sm:mb-6 transform transition-all ${
        isCorrect
          ? 'bg-gradient-to-b from-emerald-950/85 to-slate-950/95 border-emerald-400/80 ring-4 ring-emerald-500/20'
          : 'bg-gradient-to-b from-rose-950/85 to-slate-950/95 border-rose-500/80 ring-4 ring-rose-500/20'
      }`}>
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 mb-2">
          <MascotDetail
            variant="face"
            size="md"
            mood={isCorrect ? 'happy' : 'error'}
            label={isCorrect ? 'Mandou bem!' : undefined}
          />
          {isCorrect ? (
            <CheckCircle2 className="w-8 h-8 sm:w-12 sm:h-12 text-emerald-400 animate-bounce shrink-0" />
          ) : (
            <XCircle className="w-8 h-8 sm:w-12 sm:h-12 text-rose-400 animate-pulse shrink-0" />
          )}
          <h2 className="text-xl sm:text-3xl md:text-5xl font-black text-white tracking-tight">
            {isCorrect ? 'RESPOSTA CORRETA!' : isTimeout ? 'TEMPO ESGOTADO!' : 'RESPOSTA INCORRETA!'}
          </h2>
        </div>

        <p className="text-sm sm:text-lg md:text-xl font-bold text-slate-200 mt-1">
          {isCorrect ? (
            <span>
              A equipe <strong className="text-emerald-300 underline">{answeringTeam.name}</strong> faturou{' '}
              <strong className="text-amber-300">+{totalPointsShown.toLocaleString('pt-BR')} pontos</strong> e garantiu o brinde!
            </span>
          ) : (
            <span>
              A equipe <strong className="text-rose-300">{answeringTeam.name}</strong> não pontuou nesta rodada.
            </span>
          )}
        </p>

        {/* Kahoot-style Score Breakdown Pills */}
        {isCorrect && scoreBreakdown && (
          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 animate-score-pop">
            <span className="px-3 py-1 rounded-xl bg-slate-900/90 border border-slate-700 text-xs font-extrabold text-slate-200">
              Base: +{scoreBreakdown.basePoints.toLocaleString('pt-BR')}
            </span>
            {scoreBreakdown.speedBonus > 0 && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-xs font-extrabold text-cyan-200">
                <Zap className="w-3.5 h-3.5 text-cyan-300" />
                Velocidade: +{scoreBreakdown.speedBonus}
              </span>
            )}
            {scoreBreakdown.streakBonus > 0 && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-orange-500/20 border border-orange-400/50 text-xs font-extrabold text-orange-200">
                <Flame className="w-3.5 h-3.5 text-orange-300" />
                Combo x{scoreBreakdown.nextStreak}: +{scoreBreakdown.streakBonus}
              </span>
            )}
            {scoreBreakdown.multiplier > 1 && (
              <span className="px-3 py-1 rounded-xl bg-amber-400 text-slate-950 text-xs font-black shadow">
                Multiplicador {scoreBreakdown.multiplier}x!
              </span>
            )}
          </div>
        )}

        {/* Shield Protection Notice */}
        {!isCorrect && scoreBreakdown?.shieldProtected && (
          <div className="mt-3 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-cyan-500/20 border border-cyan-400 text-cyan-200 text-xs sm:text-sm font-bold animate-score-pop">
            <Shield className="w-4 h-4 shrink-0 text-cyan-300" />
            <span>Power-Up Escudo ativado! O combo x{scoreBreakdown.nextStreak} da equipe foi preservado.</span>
          </div>
        )}

        {/* Special Passed question bonus */}
        {isPassed && !isCorrect && (
          <div className="mt-3 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-amber-500/20 border border-amber-400 text-amber-200 text-xs sm:text-sm font-bold">
            <Zap className="w-4 h-4 shrink-0" />
            <span>Jogada Estratégica: {disputeWinnerTeam.name} passou a pergunta e a equipe rival errou! ({disputeWinnerTeam.name} ganha +500 pts bônus de risco).</span>
          </div>
        )}

        {/* Brinde (Candy / Chocolate) Delivery Controls */}
        <div className="mt-4 sm:mt-6 flex flex-col items-center">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 px-4 sm:px-6 py-3 rounded-2xl bg-slate-900/90 border-2 border-yellow-400/80 shadow-xl w-full sm:w-auto max-w-full">
            <Gift className="w-6 h-6 text-yellow-400 animate-bounce shrink-0" />
            <div className="text-center sm:text-left">
              <div className="text-[11px] sm:text-xs font-black uppercase text-yellow-400 tracking-wider">
                Mesa / Grupo de Comando: Brinde Físico
              </div>
              <div className="text-xs sm:text-sm font-extrabold text-white">
                {brindeAwarded === 'chocolate'
                  ? `Chocolate entregue!${extraCount > 0 ? ` (+${extraCount} extra)` : ''}`
                  : brindeAwarded === 'candy'
                  ? `1 Bala garantida para a equipe!${extraCount > 0 ? ` (+${extraCount} extra)` : ''}`
                  : 'Toque ao lado se desejar entregar um brinde bônus'}
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5 sm:ml-2">
              <button
                onClick={() => handleManualBrinde('candy')}
                className="px-3 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-500 text-xs font-bold text-white transition flex items-center gap-1 active:scale-95"
                title="Entregar bala extra"
              >
                <Gift className="w-3.5 h-3.5" /> +Bala
              </button>
              <button
                onClick={() => handleManualBrinde('chocolate')}
                className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-600 text-xs font-bold text-white transition flex items-center gap-1 active:scale-95"
                title="Entregar um chocolate"
              >
                <Award className="w-3.5 h-3.5" /> +Chocolate
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Answer Options Overview showing which was right */}
      <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 mb-5 sm:mb-6">
        {question.options.map((opt, idx) => {
          const isThisCorrect = idx === question.correctIndex;
          const wasSelected = idx === selectedIndex;

          return (
            <div
              key={idx}
              className={`p-3.5 sm:p-4 rounded-2xl border-2 flex items-center justify-between gap-2 font-bold text-white transition-all ${
                isThisCorrect
                  ? 'bg-emerald-600/90 border-emerald-300 ring-2 ring-white shadow-lg'
                  : wasSelected
                  ? 'bg-rose-900/70 border-rose-500 opacity-90'
                  : 'bg-slate-800/60 border-slate-700 opacity-45'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-black/30 flex items-center justify-center text-xs font-black shrink-0">
                  {idx === 0 ? '▲' : idx === 1 ? '◆' : idx === 2 ? '●' : '■'}
                </span>
                <span className={`text-sm sm:text-base leading-snug ${wasSelected && !isThisCorrect ? 'line-through' : ''}`}>
                  {opt.text}
                </span>
              </div>
              {isThisCorrect && (
                <span className="px-2.5 py-1 rounded-lg bg-white text-emerald-900 text-[11px] font-black uppercase flex items-center gap-1 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Correta
                </span>
              )}
              {wasSelected && !isThisCorrect && (
                <span className="px-2.5 py-1 rounded-lg bg-rose-500/30 border border-rose-300/50 text-rose-100 text-[10px] font-black uppercase shrink-0">
                  Marcada
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Educational Explanation Box for Presentation */}
      <div className="w-full bg-slate-800/90 border-2 border-cyan-500/40 rounded-2xl p-4 sm:p-6 shadow-xl mb-5 sm:mb-6">
        <div className="flex items-center gap-2 text-cyan-400 font-extrabold text-xs sm:text-sm uppercase tracking-wider mb-2">
          <HelpCircle className="w-4 h-4" /> Explicação da Resposta
        </div>
        <p className="text-slate-200 text-sm sm:text-base md:text-lg leading-relaxed font-medium">
          {question.explanation}
        </p>
        <div className="mt-3 pt-3 border-t border-slate-700/60 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span><strong>Tema:</strong> {question.category}</span>
          <span><strong>Referência:</strong> {question.caseRelation || 'Quiz Interativo ArenaQuiz'}</span>
        </div>
      </div>

      {/* Grupo de Comando Actions */}
      <div className="w-full flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-3 sm:gap-4">
        {/* If team missed, allow Grupo de Comando to pass to another team in room */}
        {!isCorrect && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400 font-bold">Repassar ponto para outra equipe:</span>
            {allTeams.filter(t => t.id !== answeringTeam.id).map(other => {
              const alreadyAwarded = awardedExtraIds.includes(other.id);
              return (
                <button
                  key={other.id}
                  disabled={alreadyAwarded}
                  onClick={() => {
                    setAwardedExtraIds(prev => [...prev, other.id]);
                    onReassignAnswer(other.id, true);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                    alreadyAwarded
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300 cursor-default'
                      : 'bg-slate-700 hover:bg-slate-600 text-white border-slate-500'
                  }`}
                >
                  {alreadyAwarded ? `✓ Ponto p/ ${other.name}` : `Dar ponto p/ ${other.name}`}
                </button>
              );
            })}
          </div>
        )}

        {/* In Todos Respondem mode, allow awarding points to other teams that also got it right */}
        {isCorrect && gameMode === 'todos' && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-cyan-300 font-bold">Todos Respondem — também acertaram:</span>
            {allTeams.filter(t => t.id !== answeringTeam.id).map(other => {
              const alreadyAwarded = awardedExtraIds.includes(other.id);
              return (
                <button
                  key={other.id}
                  disabled={alreadyAwarded}
                  onClick={() => {
                    setAwardedExtraIds(prev => [...prev, other.id]);
                    onReassignAnswer(other.id, true);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                    alreadyAwarded
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300 cursor-default'
                      : 'bg-slate-700 hover:bg-slate-600 text-white border-slate-500'
                  }`}
                >
                  {alreadyAwarded ? `✓ ${other.name}` : `+ Ponto ${other.name}`}
                </button>
              );
            })}
          </div>
        )}

        <button
          onClick={onContinue}
          className="sm:ml-auto justify-center px-8 py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:brightness-110 text-slate-950 font-black text-base sm:text-lg shadow-xl flex items-center gap-2 transform transition active:scale-95"
        >
          <span>Ver Placar da Sala</span>
          <ArrowRight className="w-5 h-5" />
        </button>
      </div>
      <p className="hidden md:block mt-3 text-[11px] text-slate-400 font-semibold">
        Atalho no PC: pressione <strong className="text-slate-200">Espaço</strong>, <strong className="text-slate-200">Enter</strong> ou <strong className="text-slate-200">→</strong> para ver o placar
      </p>
    </div>
  );
};


import { describe, it, expect } from 'vitest';
import { communitySeedQuizzes } from '../../data/communityQuizzes';

describe('Evangelical Bible Kahoots', () => {
  const bibleQuizzes = communitySeedQuizzes.filter(
    q => q.category === 'Bíblia Evangélica'
  );

  it('includes 10 Evangelical Bible Kahoots configured for 2 teams', () => {
    expect(bibleQuizzes).toHaveLength(10);
    for (const quiz of bibleQuizzes) {
      expect(quiz.recommendedTeamCount).toBe(2);
      expect(quiz.isPublic).toBe(true);
      expect(quiz.shareCode).toMatch(/^COMM-(3[1-9]|40)$/);
    }
  });

  it('has 20 valid questions with 4 options each per Kahoot', () => {
    for (const quiz of bibleQuizzes) {
      expect(quiz.questions).toHaveLength(20);
      for (const question of quiz.questions) {
        expect(question.question.trim().length).toBeGreaterThan(10);
        expect(question.options).toHaveLength(4);
        expect(question.correctIndex).toBeGreaterThanOrEqual(0);
        expect(question.correctIndex).toBeLessThanOrEqual(3);
        expect(question.explanation.trim().length).toBeGreaterThan(10);
        for (const opt of question.options) {
          expect(opt.text.trim().length).toBeGreaterThan(0);
        }
      }
    }
  });
});

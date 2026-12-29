import { describe, expect, it } from 'vitest';
import {
  calculateMastery,
  isMastered,
  getConceptStatus,
  updateProgressAfterQuiz,
  calculateLayerProgress,
} from './masteryTracker';
import { defaultConceptProgress } from '@/types';
import type { ConceptProgress, Layer } from '@/types';

const LAYER: Layer = 'lexical';

function progressWith(overrides: Partial<ConceptProgress>): ConceptProgress {
  return { ...defaultConceptProgress(), ...overrides };
}

describe('mastery threshold', () => {
  it('uses the stored score when there is no question evidence', () => {
    expect(calculateMastery(progressWith({ mastery_score: 0.42 }))).toBe(0.42);
  });

  it('isMastered uses the 0.8 threshold inclusively', () => {
    expect(isMastered(progressWith({ mastery_score: 0.79 }))).toBe(false);
    expect(isMastered(progressWith({ mastery_score: 0.8 }))).toBe(true);
    expect(isMastered(progressWith({ mastery_score: 1 }))).toBe(true);
  });
});

describe('getConceptStatus', () => {
  it('maps undefined / fresh / attempted / mastered', () => {
    expect(getConceptStatus(undefined)).toBe('unvisited');
    expect(getConceptStatus(progressWith({}))).toBe('exploring');
    expect(getConceptStatus(progressWith({ attempts: 2, mastery_score: 0.3 }))).toBe('practicing');
    expect(getConceptStatus(progressWith({ attempts: 5, mastery_score: 0.9 }))).toBe('mastered');
  });
});

describe('question evidence (issue #37)', () => {
  const day = 24 * 60 * 60 * 1000;
  function answer(p: ConceptProgress | undefined, testId: string, correct: boolean, at = 0) {
    return updateProgressAfterQuiz(p, LAYER, { testId, correct, mode: 'explore' }, at);
  }

  it('counts ten correct attempts on a single test only once', () => {
    let p = answer(undefined, 'q1', true);
    for (let i = 1; i < 10; i++) {
      p = answer(p, 'q1', true, i);
      expect(p.mastery_score).toBe(0.25);
      expect(p.status).toBe('practicing');
      expect(p.layer_progress.lexical).toBe(0.25);
    }
    expect(p.attempts).toBe(10);
    expect(p.last_attempted_at).toBe(9);
    expect(p.best_result).toBe('passed');
    expect(p.question_evidence).toEqual({
      q1: {
        attempts: 10, scored_attempts: 1,
        first: { at: 0, correct: true, mode: 'explore', kind: 'first' },
        scored: { at: 0, correct: true, mode: 'explore', kind: 'first' },
        last: { at: 9, correct: true, mode: 'explore', kind: 'retry' },
      },
    });
  });

  it('retains a first miss through retries, then replaces it at 24h without moving the deadline', () => {
    const miss = answer(undefined, 'q1', false);
    const retry = answer(miss, 'q1', true, day - 1);
    expect(retry.mastery_score).toBe(0);
    expect(retry.best_result).toBe('partial');
    expect(retry.question_evidence?.q1.scored.correct).toBe(false);
    const review = answer(retry, 'q1', true, day);
    expect(review.mastery_score).toBe(0.25);
    expect(review.question_evidence?.q1).toMatchObject({
      attempts: 3, scored_attempts: 2,
      first: { correct: false, at: 0 },
      scored: { correct: true, at: day, kind: 'review' },
    });
    expect(answer(review, 'q1', true, 2 * day).mastery_score).toBe(0.25);
  });

  it('lets learners recover from a failed round only through spaced review', () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    let p = defaultConceptProgress();
    for (const id of ids) p = answer(p, id, false);
    for (const id of ids) p = answer(p, id, true, day - 1);
    expect(p.mastery_score).toBe(0);
    expect(p.best_result).toBe('partial');
    for (const id of ids) p = answer(p, id, true, day);
    expect(p.mastery_score).toBe(1);
    expect(p.status).toBe('mastered');
    expect(p.layer_progress.lexical).toBe(1);
    expect(p.attempts).toBe(15);
    expect(Object.keys(p.question_evidence!)).toHaveLength(5);
  });

  it('deducts half a correct answer for a miss, even when the miss came first', () => {
    const rightFirst = answer(answer(undefined, 'a', true), 'b', false);
    const wrongFirst = answer(answer(undefined, 'b', false), 'a', true);
    expect(rightFirst.mastery_score).toBe(0.125);
    expect(wrongFirst.mastery_score).toBe(rightFirst.mastery_score);
    expect(rightFirst.best_result).toBe('passed');
    expect(answer(rightFirst, 'c', false).mastery_score).toBe(0);
  });

  it('requires distinct questions, caps mastery, and keeps the historical best after a failed review', () => {
    let p = defaultConceptProgress();
    for (const id of ['a', 'b', 'c']) p = answer(p, id, true);
    expect(p.status).toBe('practicing');
    p = answer(p, 'd', true);
    expect(p.status).toBe('mastered');
    expect(p.best_result).toBe('mastered');
    expect(answer(p, 'e', true).mastery_score).toBe(1);
    p = answer(p, 'e', false);
    expect(p.mastery_score).toBe(0.875);
    expect(p.status).toBe('mastered');

    const retry = answer(p, 'a', false, day - 1);
    expect(retry.status).toBe('mastered');
    expect(retry.mastery_score).toBe(p.mastery_score);
    expect(retry.layer_progress).toEqual(p.layer_progress);
    const review = answer(retry, 'a', false, day);
    expect(review.status).toBe('practicing');
    expect(review.mastery_score).toBe(0.5);
    expect(review.best_result).toBe('mastered');
  });

  it('keeps cooldowns per question and does not mutate previous evidence', () => {
    const original = answer(answer(undefined, 'early', false), 'late', false, 1000);
    const snapshot = structuredClone(original);
    const early = answer(original, 'early', true, day);
    const late = answer(early, 'late', true, day);
    expect(original).toEqual(snapshot);
    expect(late.question_evidence?.early.last.kind).toBe('review');
    expect(late.question_evidence?.late.last.kind).toBe('retry');
    expect(late.mastery_score).toBe(0.125);
  });
});

describe('calculateLayerProgress', () => {
  const conceptLayers: Record<string, Layer> = { a: 'lexical', b: 'lexical', c: 'syntax' };
  const totals: Record<Layer, number> = { lexical: 2, morphological: 0, syntax: 1, semantic: 0, pragmatic: 0 };

  it('reports the mastered fraction per layer', () => {
    const all: Record<string, ConceptProgress> = {
      a: progressWith({ mastery_score: 0.9 }),
      b: progressWith({ mastery_score: 0.5 }),
      c: progressWith({ mastery_score: 0.8 }),
    };
    const result = calculateLayerProgress(all, conceptLayers, totals);
    expect(result.lexical).toBeCloseTo(0.5);
    expect(result.syntax).toBe(1);
  });

  it('returns 0 for layers with no concepts and ignores unknown ids', () => {
    const all: Record<string, ConceptProgress> = {
      ghost: progressWith({ mastery_score: 1 }),
    };
    const result = calculateLayerProgress(all, conceptLayers, totals);
    expect(result.morphological).toBe(0);
    expect(result.semantic).toBe(0);
    expect(result.pragmatic).toBe(0);
    expect(result.lexical).toBe(0);
  });
});

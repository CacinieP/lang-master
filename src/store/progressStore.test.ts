import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { updateProgressAfterQuiz } from '@/services/masteryTracker';
import { useProgressStore } from './progressStore';
import { defaultConceptProgress, defaultProfile } from '@/types';
import type { Layer } from '@/types';

function createLocalStorageMock() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
}

function record(testId: string, correct = true, conceptId = 'alpha') {
  useProgressStore.getState().recordQuizResult(conceptId, 'lexical', {
    testId, correct, mode: 'explore',
  });
}

const conceptLayers: Record<string, Layer> = { alpha: 'lexical', beta: 'lexical' };
const totals: Record<Layer, number> = { lexical: 2, morphological: 0, syntax: 0, semantic: 0, pragmatic: 0 };

beforeEach(() => {
  vi.stubGlobal('localStorage', createLocalStorageMock());
  useProgressStore.setState({
    conceptProgress: {},
    layerProgress: { lexical: 0, morphological: 0, syntax: 0, semantic: 0, pragmatic: 0 },
    conceptLayers: {},
    totalPerLayer: { lexical: 0, morphological: 0, syntax: 0, semantic: 0, pragmatic: 0 },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('progressStore', () => {
  it('loads legacy aggregates without inventing evidence or adding them to new scores', () => {
    const legacy = { ...defaultConceptProgress(), attempts: 3, mastery_score: 0.9, best_result: 'mastered' };
    delete legacy.question_evidence;
    localStorage.setItem(
      'langmaster_progress',
      JSON.stringify({ alpha: legacy }),
    );
    useProgressStore.getState().load(conceptLayers, totals);
    expect(useProgressStore.getState().getMasteryScore('alpha')).toBe(0.9);
    expect(useProgressStore.getState().layerProgress.lexical).toBeCloseTo(0.5);
    record('q1');
    useProgressStore.getState().load(conceptLayers, totals);
    record('q1');
    const current = useProgressStore.getState().conceptProgress.alpha;
    expect(current.attempts).toBe(5);
    expect(current.best_result).toBe('mastered');
    expect(current.mastery_score).toBe(0.9);
    expect(Object.keys(current.question_evidence!)).toEqual(['q1']);
    for (const id of ['q2', 'q3', 'q4']) record(id, false);
    const reassessed = useProgressStore.getState().conceptProgress.alpha;
    expect(reassessed.mastery_score).toBe(0);
    expect(reassessed.status).toBe('practicing');
    expect(reassessed.best_result).toBe('mastered');
  });

  it('cannot top up a legacy score by replaying a single question', () => {
    const legacy = { ...defaultConceptProgress(), attempts: 2, mastery_score: 0.6 };
    delete legacy.question_evidence;
    localStorage.setItem('langmaster_progress', JSON.stringify({ alpha: legacy }));
    useProgressStore.getState().load(conceptLayers, totals);
    record('q1');
    record('q1');
    expect(useProgressStore.getState().getMasteryScore('alpha')).toBe(0.6);
    expect(useProgressStore.getState().getConceptStatus('alpha')).toBe('practicing');
  });

  it('recordQuizResult updates mastery, status and persistence', () => {
    useProgressStore.getState().load(conceptLayers, totals);
    record('q1');
    const s = useProgressStore.getState();
    expect(s.getMasteryScore('alpha')).toBe(0.25);
    expect(s.getConceptStatus('alpha')).toBe('practicing');
    const persisted = JSON.parse(localStorage.getItem('langmaster_progress')!);
    expect(persisted.alpha.attempts).toBe(1);
  });

  it('keeps first answers across reloads and scopes evidence to its concept', () => {
    useProgressStore.getState().load(conceptLayers, totals);
    record('q1', false);
    useProgressStore.getState().load(conceptLayers, totals);
    record('q1');
    record('q1', true, 'beta');
    useProgressStore.getState().load(conceptLayers, totals);
    const s = useProgressStore.getState();
    expect(s.getMasteryScore('alpha')).toBe(0);
    expect(s.getMasteryScore('beta')).toBe(0.25);
    expect(s.conceptProgress.alpha.question_evidence?.q1).toMatchObject({
      first: { correct: false }, last: { kind: 'retry', correct: true },
      attempts: 2, scored_attempts: 1,
    });
  });

  it('does not overwrite earlier evidence from another tab with stale state', () => {
    record('q1');
    const stale = useProgressStore.getState().conceptProgress;
    record('q2', false);
    record('other', true, 'beta');
    useProgressStore.setState({ conceptProgress: stale });
    record('q2');
    useProgressStore.getState().load(conceptLayers, totals);
    const { alpha, beta } = useProgressStore.getState().conceptProgress;
    expect(alpha.mastery_score).toBe(0.125);
    expect(alpha.question_evidence?.q2.first.correct).toBe(false);
    expect(alpha.question_evidence?.q2.last.kind).toBe('retry');
    expect(beta.attempts).toBe(1);
  });

  it('keeps unsaved first answers in memory through a temporary storage failure', () => {
    record('q1');
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    record('q2', false);
    record('q2');
    useProgressStore.getState().load(conceptLayers, totals);
    const current = useProgressStore.getState().conceptProgress.alpha;
    expect(current.attempts).toBe(3);
    expect(current.question_evidence?.q2.first.correct).toBe(false);
    expect(current.mastery_score).toBe(0.125);
  });

  it('keeps both questions when another tab saves during a write failure', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    record('q1', false);
    const other = updateProgressAfterQuiz(undefined, 'lexical', {
      testId: 'q2', correct: true, mode: 'challenge',
    });
    localStorage.setItem('langmaster_progress', JSON.stringify({ alpha: other }));
    record('q1');
    useProgressStore.getState().load(conceptLayers, totals);
    const current = useProgressStore.getState().conceptProgress.alpha;
    expect(current.mastery_score).toBe(0.125);
    expect(current.attempts).toBe(3);
    expect(current.question_evidence?.q1).toMatchObject({
      first: { correct: false }, last: { kind: 'retry' }, attempts: 2,
    });
    expect(current.question_evidence?.q2.first.mode).toBe('challenge');
    expect(current.layer_progress.lexical).toBe(current.mastery_score);
  });

  it('does not change mastered concepts or layer totals on a retry', () => {
    useProgressStore.getState().load(conceptLayers, totals);
    for (const id of ['a', 'b', 'c', 'd']) record(id);
    record('a', false);
    const s = useProgressStore.getState();
    expect(s.getConceptStatus('alpha')).toBe('mastered');
    expect([...s.getMasteredConceptIds()]).toEqual(['alpha']);
    expect(s.layerProgress.lexical).toBeCloseTo(0.5);
  });

  it('unknown concepts read as unvisited with zero mastery', () => {
    expect(useProgressStore.getState().getConceptStatus('ghost')).toBe('unvisited');
    expect(useProgressStore.getState().getMasteryScore('ghost')).toBe(0);
  });
});

// Issue #19: progress save-failure toast follows the UI language.
describe('save-failure toast localization (issue #19)', () => {
  it('uses the current profile language for the toast', async () => {
    const { useUserStore } = await import('./userStore');
    const { useUIStore } = await import('./uiStore');
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
      clear: () => {},
    });
    useUserStore.setState({ profile: { ...defaultProfile(), ui_language: 'en' } });
    useUIStore.setState({ toasts: [] });
    useProgressStore.getState().load(conceptLayers, totals);
    record('q1');
    const toasts = useUIStore.getState().toasts;
    expect(toasts).toHaveLength(1);
    expect(toasts[0].text).toBe('Save failed — check browser storage');
  });
});

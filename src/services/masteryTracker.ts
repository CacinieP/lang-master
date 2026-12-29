import type { ConceptProgress, ConceptStatus, Layer, QuizAttempt, QuestionEvidence } from '@/types';
import { defaultConceptProgress } from '@/types';

const MASTERY_THRESHOLD = 0.8;
const TARGET_CORRECT = 4;
const MISS_WEIGHT = 0.5;
export const REVIEW_HOURS = 24;
const REVIEW_INTERVAL_MS = REVIEW_HOURS * 60 * 60 * 1000;

export interface QuizResult {
  testId: string;
  correct: boolean;
  mode: QuizAttempt['mode'];
}

export function calculateMastery(progress: ConceptProgress): number {
  const questions = Object.values(progress.question_evidence ?? {});
  if (!questions.length) return progress.mastery_score;

  // Each question contributes once, independent of order. In a five-question
  // concept, three correct answers are insufficient and four plus one miss pass.
  const correct = questions.filter(q => q.scored.correct).length;
  const wrong = questions.length - correct;
  const score = Math.min(1, Math.max(0, (correct - MISS_WEIGHT * wrong) / TARGET_CORRECT));

  // A single new answer should neither erase nor add to an old aggregate.
  // Retire its floor once we have enough distinct questions to assess mastery.
  return questions.length < TARGET_CORRECT
    ? Math.max(score, progress.legacy_mastery_score ?? 0)
    : score;
}

export function isMastered(progress: ConceptProgress): boolean {
  return calculateMastery(progress) >= MASTERY_THRESHOLD;
}

export function getConceptStatus(progress: ConceptProgress | undefined): ConceptStatus {
  if (!progress) return 'unvisited';
  if (isMastered(progress)) return 'mastered';
  if (progress.attempts > 0) return 'practicing';
  return 'exploring';
}

export function updateProgressAfterQuiz(
  existing: ConceptProgress | undefined,
  layer: Layer,
  { testId, correct, mode }: QuizResult,
  now = Date.now(),
): ConceptProgress {
  const progress = existing ?? defaultConceptProgress();
  const previous = progress.question_evidence?.[testId];
  // Practice must neither advance mastery nor postpone the next review.
  const retry = previous && now - previous.scored.at < REVIEW_INTERVAL_MS;
  const attempt: QuizAttempt = {
    at: now, correct, mode,
    kind: !previous ? 'first' : retry ? 'retry' : 'review',
  };
  const evidence: QuestionEvidence = {
    attempts: (previous?.attempts ?? 0) + 1,
    scored_attempts: (previous?.scored_attempts ?? 0) + (retry ? 0 : 1),
    first: previous?.first ?? attempt,
    scored: retry ? previous.scored : attempt,
    last: attempt,
  };
  const next: ConceptProgress = {
    ...progress,
    attempts: progress.attempts + 1,
    last_attempted_at: now,
    question_evidence: { ...progress.question_evidence, [testId]: evidence },
  };
  if (retry) return next;

  if (!progress.question_evidence) next.legacy_mastery_score = progress.mastery_score;
  next.mastery_score = calculateMastery(next);
  next.status = getConceptStatus(next);
  if (next.status === 'mastered') next.best_result = 'mastered';
  else if (correct && next.best_result === 'partial') next.best_result = 'passed';
  next.layer_progress = { ...progress.layer_progress, [layer]: next.mastery_score };
  return next;
}

export function calculateLayerProgress(
  allProgress: Record<string, ConceptProgress>,
  conceptLayers: Record<string, Layer>,
  totalPerLayer: Record<Layer, number>,
): Record<Layer, number> {
  const masteredPerLayer: Record<Layer, number> = {
    lexical: 0,
    morphological: 0,
    syntax: 0,
    semantic: 0,
    pragmatic: 0,
  };

  for (const [id, progress] of Object.entries(allProgress)) {
    const layer = conceptLayers[id];
    if (layer && isMastered(progress)) {
      masteredPerLayer[layer]++;
    }
  }

  const result: Record<Layer, number> = {
    lexical: 0,
    morphological: 0,
    syntax: 0,
    semantic: 0,
    pragmatic: 0,
  };

  for (const layer of Object.keys(totalPerLayer) as Layer[]) {
    const total = totalPerLayer[layer];
    result[layer] = total > 0 ? masteredPerLayer[layer] / total : 0;
  }

  return result;
}

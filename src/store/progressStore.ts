import { create } from 'zustand';
import type { ConceptProgress, ConceptStatus, Layer } from '@/types';
import { loadProgress, saveProgress } from '@/services/storage';
import {
  calculateLayerProgress, calculateMastery, getConceptStatus, isMastered,
  updateProgressAfterQuiz, type QuizResult,
} from '@/services/masteryTracker';
import { useUIStore } from './uiStore';
import { useUserStore } from './userStore';
import { t } from '@/utils/i18n';

interface ProgressState {
  conceptProgress: Record<string, ConceptProgress>;
  layerProgress: Record<Layer, number>;
  conceptLayers: Record<string, Layer>;
  totalPerLayer: Record<Layer, number>;

  load: (conceptLayers: Record<string, Layer>, totalPerLayer: Record<Layer, number>) => void;
  recordQuizResult: (conceptId: string, layer: Layer, result: QuizResult) => void;
  getConceptStatus: (conceptId: string) => ConceptStatus;
  getMasteryScore: (conceptId: string) => number;
  getMasteredConceptIds: () => Set<string>;
}

export const useProgressStore = create<ProgressState>((set, get) => ({
  conceptProgress: {},
  layerProgress: { lexical: 0, morphological: 0, syntax: 0, semantic: 0, pragmatic: 0 },
  conceptLayers: {},
  totalPerLayer: { lexical: 0, morphological: 0, syntax: 0, semantic: 0, pragmatic: 0 },

  load: (conceptLayers, totalPerLayer) => {
    const progress = loadProgress();
    const layerProgress = calculateLayerProgress(progress, conceptLayers, totalPerLayer);
    set({ conceptProgress: progress, layerProgress, conceptLayers, totalPerLayer });
  },

  recordQuizResult: (conceptId, layer, result) => {
    const { conceptProgress, conceptLayers, totalPerLayer } = get();
    // Another tab may have recorded the first answer since load. Prefer the
    // saved copy unless this tab has newer attempts that failed to persist.
    const newProgress = { ...loadProgress() };
    for (const [id, local] of Object.entries(conceptProgress)) {
      if (!newProgress[id] || local.attempts > newProgress[id].attempts) newProgress[id] = local;
    }
    newProgress[conceptId] = updateProgressAfterQuiz(newProgress[conceptId], layer, result);
    const layerProgress = calculateLayerProgress(newProgress, conceptLayers, totalPerLayer);
    saveProgress(newProgress) || useUIStore.getState().addToast(t('save_failed', useUserStore.getState().profile.ui_language), 'error');
    set({ conceptProgress: newProgress, layerProgress });
  },

  getConceptStatus: (conceptId) => getConceptStatus(get().conceptProgress[conceptId]),

  getMasteryScore: (conceptId) => {
    const progress = get().conceptProgress[conceptId];
    return progress ? calculateMastery(progress) : 0;
  },

  getMasteredConceptIds: () => {
    const { conceptProgress } = get();
    const ids = new Set<string>();
    for (const [id, p] of Object.entries(conceptProgress)) {
      if (isMastered(p)) ids.add(id);
    }
    return ids;
  },
}));

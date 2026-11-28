import type { Condition } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';

/** Adalara (Svelte) geçen, içerikten türetilmiş düz veri tipleri. */
export interface PredictOption {
  id: string;
  label: string;
  correct: boolean;
  feedback: string;
}

export interface PredictConfig {
  prompt: string;
  options: PredictOption[];
}

export interface PresetConfig {
  id: string;
  label: string;
  description?: string;
  values: SimParams;
}

export interface DemoConfig {
  param: string;
  to: number;
  durationMs: number;
}

export interface ChallengeConfig {
  id: string;
  goal: string;
  hint: string;
  conditions: Condition[];
  ask?: {
    prompt: string;
    options: { id: string; label: string }[];
    correct: string;
    explanation: string;
  };
  success: string;
  unlocks?: string;
}

export interface FadedField {
  id: string;
  label: string;
  unit?: string;
  /** Derleme anında fizik modelinden hesaplanan doğru cevap */
  answer: number;
  /** Cevabın birimiyle biçimlendirilmiş hali ("40,00 m/s") */
  answerText: string;
  tolerance: number;
  hint: string;
}

interface QuizBase {
  id: string;
  prompt: string;
  explanation: string;
  /** Maddenin hedeflediği yanılgının kısa adı */
  misconceptionTitle?: string;
}

export interface ChoiceQuizItem extends QuizBase {
  type: 'choice';
  options: { id: string; label: string }[];
  correct: string;
}

export interface NumericQuizItem extends QuizBase {
  type: 'numeric';
  unit?: string;
  tolerance: number;
  /** Sabit cevap ya da öğrencinin o anki simülasyon durumundan okunacak büyüklük */
  answer: { value: number } | { live: string };
}

export type QuizItemView = ChoiceQuizItem | NumericQuizItem;

import { useEffect, useRef, useState } from 'react';
import type { ConceptNode } from '@/types';
import { REVIEW_HOURS } from '@/services/masteryTracker';
import { checkAnswer } from '@/services/semanticValidator';
import { useProgressStore } from '@/store/progressStore';
import { useUserStore } from '@/store/userStore';
import { QuestionText } from '../common/QuestionText';
import { t } from '@/utils/i18n';
import './SemanticQuiz.css';

interface Props {
  concept: ConceptNode;
}

export function SemanticQuiz({ concept }: Props) {
  const [currentTestIndex, setCurrentTestIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(false);
  const submittedTest = useRef<string | null>(null);
  const [results, setResults] = useState<boolean[]>([]);
  const recordQuizResult = useProgressStore((s) => s.recordQuizResult);
  const mastery = useProgressStore((s) => s.getMasteryScore(concept.id));
  const uiLanguage = useUserStore((s) => s.profile.ui_language);
  const zh = uiLanguage === 'zh';

  const tests = concept.semantic_tests;
  const allAnswered = results.length === tests.length;
  const test = tests[currentTestIndex];

  const handleSubmit = () => {
    // Two callbacks can run before React commits showResult.
    if (!test || !selectedAnswer || showResult || submittedTest.current === test.id) return;
    submittedTest.current = test.id;
    setShowResult(true);
    const result = checkAnswer(test, selectedAnswer, uiLanguage);
    recordQuizResult(concept.id, concept.layer, {
      testId: test.id, correct: result.correct, mode: 'explore',
    });
    setResults((prev) => [...prev, result.correct]);
  };

  const handleNext = () => {
    if (currentTestIndex < tests.length - 1) {
      setCurrentTestIndex(currentTestIndex + 1);
      setSelectedAnswer(null);
      setShowResult(false);
    }
  };

  const handleRetry = () => {
    // Only reset this round. The progress store recognizes retries by test ID.
    submittedTest.current = null;
    setCurrentTestIndex(0);
    setSelectedAnswer(null);
    setShowResult(false);
    setResults([]);
  };

  // Keyboard parity with challenge mode (issue #19): 1-4 select, Enter
  // submits / advances. Buttons keep their native Enter behavior.
  // NOTE: must stay above every conditional return (rules of hooks).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.tagName === 'BUTTON') return;
      if (allAnswered) {
        if (e.key === 'Enter' && !e.repeat) {
          e.preventDefault();
          handleRetry();
        }
        return;
      }
      if (!test) return;
      if (!showResult) {
        const idx = ['1', '2', '3', '4'].indexOf(e.key);
        if (idx >= 0 && idx < test.options.length) {
          e.preventDefault();
          setSelectedAnswer(test.options[idx]);
          return;
        }
        if (e.key === 'Enter' && !e.repeat && selectedAnswer) {
          e.preventDefault();
          handleSubmit();
        }
      } else if (e.key === 'Enter' && !e.repeat) {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (tests.length === 0) return null;

  if (allAnswered) {
    const correctCount = results.filter(Boolean).length;
    return (
      <div className="semantic-quiz">
        <h4 className="quiz-title">{zh ? '测验完成！' : 'Quiz Complete!'}</h4>
        <div className="quiz-summary">
          <p className="quiz-summary-score">
            {zh ? `答对 ${correctCount}/${tests.length} 题` : `${correctCount}/${tests.length} correct`}
          </p>
          <div className="quiz-summary-bar">
            <div className="quiz-summary-fill" style={{ width: `${(correctCount / tests.length) * 100}%` }} />
          </div>
          <p className="quiz-mastery">
            {t('quiz_mastery', uiLanguage)} {Math.round(mastery * 1000) / 10}%
            {' · '}{t('quiz_review_hint', uiLanguage).replace('{hours}', String(REVIEW_HOURS))}
          </p>
        </div>
        <button className="btn-primary" onClick={handleRetry}>
          {zh ? '重新测验' : 'Retry'}
        </button>
      </div>
    );
  }

  if (!test) return null;

  return (
    <div className="semantic-quiz">
      <h4 className="quiz-title">
        {uiLanguage === 'zh' ? '语义验证' : 'Semantic Verification'}
        <span className="quiz-progress">{currentTestIndex + 1}/{tests.length}</span>
      </h4>

      <div className="quiz-question">
        <QuestionText
          text={uiLanguage === 'zh' ? test.question : (test.question_en || test.question)}
          fallbackLanguage={test.language_context}
        />
      </div>

      <div className="quiz-options">
        {test.options.map((option, i) => (
          <label
            key={i}
            className={`quiz-option ${selectedAnswer === option ? 'selected' : ''} ${
              showResult && option === test.correct_answer ? 'correct' : ''
            } ${showResult && selectedAnswer === option && option !== test.correct_answer ? 'wrong' : ''}`}
          >
            <input
              type="radio"
              name={`quiz-${test.id}`}
              value={option}
              checked={selectedAnswer === option}
              onChange={() => !showResult && setSelectedAnswer(option)}
              disabled={showResult}
            />
            <span className="quiz-option-key">{i + 1}</span>
            <code>{option}</code>
          </label>
        ))}
      </div>

      {!showResult && (
        <p className="quiz-keyboard-hint">{t('quiz_keyboard_hint', uiLanguage)}</p>
      )}

      {showResult && selectedAnswer && (() => {
        const result = checkAnswer(test, selectedAnswer, uiLanguage);
        return (
          <div className="quiz-feedback">
            <div className={`quiz-result ${result.correct ? 'correct' : 'wrong'}`}>
              {result.feedback}
            </div>
            <div className="quiz-explanation">
              <span className="explanation-label">{t('explanation_label', uiLanguage)}</span>
              {result.explanation}
            </div>
            {!result.correct && result.selected_note && (
              <div className="quiz-choice-note">
                <span className="choice-note-label">{t('your_choice_label', uiLanguage)}</span>
                {result.selected_note}
              </div>
            )}
            {result.trap_note && (
              <div className="quiz-trap-note">⚠ {result.trap_note}</div>
            )}
          </div>
        );
      })()}

      <div className="quiz-actions">
        {!showResult ? (
          <button
            className="btn-primary"
            onClick={handleSubmit}
            disabled={!selectedAnswer}
          >
            {uiLanguage === 'zh' ? '提交' : 'Submit'}
          </button>
        ) : (
          <button className="btn-primary" onClick={handleNext}>
            {currentTestIndex < tests.length - 1
              ? (zh ? '下一题' : 'Next')
              : (zh ? '查看结果' : 'View Results')}
          </button>
        )}
      </div>
    </div>
  );
}

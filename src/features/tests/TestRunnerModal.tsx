import React, { useEffect, useState } from 'react';
import { MaterialTest } from '@shared/types/content';
import { NetworkSnapshot } from '@shared/types/ipc';

interface TestRunnerModalProps {
  test: MaterialTest;
  onClose: () => void;
  onCompleted: (snapshot: NetworkSnapshot) => void;
}

export function TestRunnerModal({
  test,
  onClose,
  onCompleted,
}: TestRunnerModalProps): React.ReactElement {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isCurrentCorrect, setIsCurrentCorrect] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [finished, setFinished] = useState(false);
  const [questionImageSrc, setQuestionImageSrc] = useState<string | null>(null);

  const question = test.questions.at(currentIndex);
  const isMultiChoice = (question?.correctOptionIndices.length ?? 0) > 1;

  useEffect(() => {
    let active = true;
    setQuestionImageSrc(null);
    const imgMeta = question?.image;
    if (!imgMeta) return;
    void window.electronAPI.readAttachmentBase64(imgMeta).then((b64) => {
      if (!active || !b64) return;
      const ext = imgMeta.fileName.split('.').pop()?.toLowerCase() ?? 'png';
      const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
      setQuestionImageSrc(`data:${mime};base64,${b64}`);
    });
    return () => {
      active = false;
    };
  }, [question]);

  const toggleOption = (idx: number): void => {
    if (isSubmitted) return;
    if (isMultiChoice) {
      setSelectedIndices((prev) =>
        prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b)
      );
    } else {
      setSelectedIndices([idx]);
    }
  };

  const handleCheckAnswer = (): void => {
    if (!question || selectedIndices.length === 0 || isSubmitted) return;
    const expected = [...question.correctOptionIndices].sort((a, b) => a - b);
    const actual = [...selectedIndices].sort((a, b) => a - b);
    const exactMatch =
      expected.length === actual.length && expected.every((val, idx) => val === actual[idx]);

    setIsCurrentCorrect(exactMatch);
    setIsSubmitted(true);
    if (exactMatch) {
      setCorrectCount((c) => c + 1);
    }
  };

  const handleNext = async (): Promise<void> => {
    if (currentIndex + 1 < test.questions.length) {
      setCurrentIndex((i) => i + 1);
      setSelectedIndices([]);
      setIsSubmitted(false);
      setIsCurrentCorrect(false);
    } else {
      setFinished(true);
      const updated = await window.electronAPI.recordTestCompletion(
        test.id,
        correctCount,
        test.questions.length
      );
      onCompleted(updated);
    }
  };

  const handleRestart = (): void => {
    setCurrentIndex(0);
    setSelectedIndices([]);
    setIsSubmitted(false);
    setIsCurrentCorrect(false);
    setCorrectCount(0);
    setFinished(false);
  };
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 55, padding: '1rem' }}>
      <div style={{ background: '#fff', padding: '1.75rem', borderRadius: '14px', width: '100%', maxWidth: '640px', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
          <strong>{test.title}</strong>
          <button type="button" onClick={onClose} style={{ border: 'none', background: '#f1f5f9', padding: '0.35rem 0.75rem', borderRadius: '6px', cursor: 'pointer', fontWeight: 600 }}>
            Закрыть
          </button>
        </div>

        {finished ? (
          <div style={{ textAlign: 'center', padding: '1.5rem 0' }}>
            <h2 style={{ margin: '0 0 0.5rem 0' }}>Тест для самопроверки завершён!</h2>
            <p style={{ fontSize: '1.15rem', color: '#1e293b' }}>
              Ваш результат: <strong>{correctCount} из {test.questions.length}</strong> (
              {Math.round((correctCount / Math.max(1, test.questions.length)) * 100)}%)
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', marginTop: '1.5rem' }}>
              <button type="button" onClick={handleRestart} style={{ padding: '0.6rem 1.2rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                Пройти заново
              </button>
              <button type="button" onClick={onClose} style={{ padding: '0.6rem 1.2rem', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                Вернуться к пособию
              </button>
            </div>
          </div>
        ) : question ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
              Вопрос {currentIndex + 1} из {test.questions.length} •{' '}
              {isMultiChoice ? 'Выберите несколько вариантов' : 'Выберите один вариант'}
            </div>

            <h3 style={{ margin: 0, lineHeight: 1.4 }}>{question.text}</h3>

            {questionImageSrc && (
              <div style={{ textAlign: 'center', background: '#f8fafc', padding: '0.75rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <img
                  src={questionImageSrc}
                  alt="Иллюстрация к вопросу"
                  style={{ maxWidth: '100%', maxHeight: '300px', borderRadius: '6px', objectFit: 'contain' }}
                />
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {question.options.map((opt, idx) => {
                const isSelected = selectedIndices.includes(idx);
                const isActuallyRight = question.correctOptionIndices.includes(idx);

                let borderColor = isSelected ? '#2563eb' : '#cbd5e1';
                let bgColor = isSelected ? '#eff6ff' : '#fff';

                if (isSubmitted) {
                  if (isActuallyRight) {
                    borderColor = '#16a34a';
                    bgColor = '#dcfce7';
                  } else if (isSelected && !isActuallyRight) {
                    borderColor = '#dc2626';
                    bgColor = '#fee2e2';
                  }
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={isSubmitted}
                    onClick={() => toggleOption(idx)}
                    style={{
                      textAlign: 'left',
                      padding: '0.75rem 1rem',
                      borderRadius: '8px',
                      border: `2px solid ${borderColor}`,
                      background: bgColor,
                      cursor: isSubmitted ? 'default' : 'pointer',
                      fontSize: '0.95rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.6rem',
                    }}
                  >
                    <span style={{ fontWeight: 700 }}>
                      {isMultiChoice ? (isSelected ? '☑' : '☐') : isSelected ? '◉' : '○'}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>

            {isSubmitted && (
              <div
                style={{
                  padding: '1rem',
                  borderRadius: '8px',
                  background: isCurrentCorrect ? '#f0fdf4' : '#fef2f2',
                  border: `1px solid ${isCurrentCorrect ? '#86efac' : '#fca5a5'}`,
                  color: isCurrentCorrect ? '#166534' : '#991b1b',
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>
                  {isCurrentCorrect ? '✅ Верно!' : '❌ Вы ошиблись'}
                </div>
                <div style={{ fontSize: '0.92rem', lineHeight: 1.5, color: '#0f172a' }}>
                  <strong>Пояснение:</strong> {question.explanation}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              {!isSubmitted ? (
                <button
                  type="button"
                  disabled={selectedIndices.length === 0}
                  onClick={handleCheckAnswer}
                  style={{
                    padding: '0.65rem 1.35rem',
                    borderRadius: '8px',
                    border: 'none',
                    background: selectedIndices.length === 0 ? '#94a3b8' : '#2563eb',
                    color: '#fff',
                    fontWeight: 600,
                    cursor: selectedIndices.length === 0 ? 'not-allowed' : 'pointer',
                  }}
                >
                  Ответить
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleNext()}
                  style={{
                    padding: '0.65rem 1.35rem',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#0f172a',
                    color: '#fff',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {currentIndex + 1 < test.questions.length ? 'Следующий вопрос →' : 'Завершить тест'}
                </button>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

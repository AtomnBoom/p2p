import React, { useState } from 'react';
import { MaterialTest, StudyMaterial, TestQuestion } from '@shared/types/content';
import { NetworkSnapshot } from '@shared/types/ipc';

interface TestEditorModalProps {
  material: StudyMaterial;
  existingTest: MaterialTest | null;
  isAdminProposalMode: boolean;
  onClose: () => void;
  onSaved: (snapshot: NetworkSnapshot) => void;
}

function createEmptyQuestion(): TestQuestion {
  return {
    id: crypto.randomUUID(),
    text: '',
    image: null,
    options: ['', '', ''],
    correctOptionIndices: Array.of(0),
    explanation: '',
  };
}

export function TestEditorModal({
  material,
  existingTest,
  isAdminProposalMode,
  onClose,
  onSaved,
}: TestEditorModalProps): React.ReactElement {
  const [title, setTitle] = useState(
    existingTest?.title ?? `Тест для самопроверки: ${material.title}`
  );
  const [questions, setQuestions] = useState<TestQuestion[]>(
    existingTest?.questions.length ? existingTest.questions : [createEmptyQuestion()]
  );
  const [error, setError] = useState<string | null>(null);

  const updateQuestion = (index: number, patch: Partial<TestQuestion>): void => {
    setQuestions((prev) =>
      prev.map((q, idx) => (idx === index ? { ...q, ...patch } : q))
    );
  };

  const toggleCorrectOption = (qIndex: number, optIndex: number): void => {
    const target = questions[qIndex];
    if (!target) return;
    const exists = target.correctOptionIndices.includes(optIndex);
    let nextCorrect: number[];
    if (exists) {
      nextCorrect = target.correctOptionIndices.filter((i) => i !== optIndex);
      if (nextCorrect.length === 0) nextCorrect = [optIndex];
    } else {
      nextCorrect = [...target.correctOptionIndices, optIndex].sort((a, b) => a - b);
    }
    updateQuestion(qIndex, { correctOptionIndices: nextCorrect });
  };

  const updateOptionText = (qIndex: number, optIndex: number, value: string): void => {
    const target = questions[qIndex];
    if (!target) return;
    const nextOptions = target.options.map((opt, idx) => (idx === optIndex ? value : opt));
    updateQuestion(qIndex, { options: nextOptions });
  };

  const addOption = (qIndex: number): void => {
    const target = questions[qIndex];
    if (!target || target.options.length >= 6) return;
    updateQuestion(qIndex, { options: [...target.options, ''] });
  };

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q || !q.text.trim() || !q.explanation.trim() || q.options.some((o) => !o.trim())) {
        setError(`Заполните текст вопроса, все варианты ответа и пояснение в вопросе №${i + 1}`);
        return;
      }
    }
    setError(null);
    try {
      const updated = await window.electronAPI.saveTestOrProposal({
        materialId: material.id,
        title,
        questions,
      });
      onSaved(updated);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ошибка сохранения теста');
    }
  };
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 55, padding: '1rem' }}>
      <form onSubmit={handleSubmit} style={{ background: '#fff', padding: '1.5rem', borderRadius: '12px', width: '100%', maxWidth: '720px', maxHeight: '90vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <h3 style={{ margin: 0 }}>
          Конструктор теста к пособию «{material.title}»
          {isAdminProposalMode && ' (На одобрение Владельцу)'}
        </h3>

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Название теста"
          style={{ padding: '0.6rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 600 }}
          required
        />

        {questions.map((q, qIdx) => (
          <div key={q.id} style={{ background: '#f8fafc', padding: '1rem', borderRadius: '8px', border: '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>Вопрос №{qIdx + 1} (отметьте галочкой правильные варианты)</strong>
              {questions.length > 1 && (
                <button type="button" onClick={() => setQuestions((prev) => prev.filter((_, idx) => idx !== qIdx))} style={{ color: '#dc2626', background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.85rem' }}>
                  Удалить вопрос
                </button>
              )}
            </div>

            <input
              type="text"
              placeholder="Формулировка вопроса..."
              value={q.text}
              onChange={(e) => updateQuestion(qIdx, { text: e.target.value })}
              style={{ padding: '0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
              required
            />

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <button
                type="button"
                onClick={async () => {
                  const img = await window.electronAPI.pickQuestionImage();
                  if (img) updateQuestion(qIdx, { image: img });
                }}
                style={{ fontSize: '0.82rem', padding: '0.35rem 0.7rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
              >
                {q.image ? 'Заменить рисунок/график' : '+ Прикрепить рисунок или график к вопросу'}
              </button>
              {q.image && (
                <>
                  <span style={{ fontSize: '0.82rem', color: '#166534', fontWeight: 600 }}>{q.image.fileName}</span>
                  <button
                    type="button"
                    onClick={() => updateQuestion(qIdx, { image: null })}
                    style={{ fontSize: '0.8rem', color: '#dc2626', background: 'none', border: 'none', cursor: 'pointer' }}
                  >
                    Удалить
                  </button>
                </>
              )}
            </div>

            {q.options.map((opt, optIdx) => {
              const isChecked = q.correctOptionIndices.includes(optIdx);
              return (
                <div key={optIdx} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleCorrectOption(qIdx, optIdx)}
                    title="Отметить как правильный ответ"
                    style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                  />
                  <input
                    type="text"
                    placeholder={`Вариант ответа ${optIdx + 1}`}
                    value={opt}
                    onChange={(e) => updateOptionText(qIdx, optIdx, e.target.value)}
                    style={{ flex: 1, padding: '0.45rem', borderRadius: '6px', border: isChecked ? '2px solid #16a34a' : '1px solid #cbd5e1' }}
                    required
                  />
                </div>
              );
            })}

            {q.options.length < 6 && (
              <button type="button" onClick={() => addOption(qIdx)} style={{ alignSelf: 'flex-start', fontSize: '0.8rem', padding: '0.3rem 0.65rem', borderRadius: '4px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}>
                + Добавить вариант ответа
              </button>
            )}

            <textarea
              rows={2}
              placeholder="Пояснение (почему ответ верный или почему студент ошибся) — обязательно *"
              value={q.explanation}
              onChange={(e) => updateQuestion(qIdx, { explanation: e.target.value })}
              style={{ padding: '0.55rem', borderRadius: '6px', border: '1px solid #93c5fd', background: '#eff6ff', fontFamily: 'inherit' }}
              required
            />
          </div>
        ))}

        <button type="button" onClick={() => setQuestions((prev) => [...prev, createEmptyQuestion()])} style={{ alignSelf: 'flex-start', padding: '0.5rem 0.9rem', borderRadius: '6px', border: '1px dashed #2563eb', background: '#eff6ff', color: '#1d4ed8', fontWeight: 600, cursor: 'pointer' }}>
          + Добавить ещё вопрос
        </button>

        {error && <div style={{ color: '#991b1b', background: '#fee2e2', padding: '0.6rem', borderRadius: '6px' }}>{error}</div>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button type="button" onClick={onClose} style={{ padding: '0.55rem 1rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff' }}>Отмена</button>
          <button type="submit" style={{ padding: '0.55rem 1.2rem', borderRadius: '6px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 600 }}>
            {isAdminProposalMode ? 'Отправить тест на одобрение' : 'Сохранить тест'}
          </button>
        </div>
      </form>
    </div>
  );
}

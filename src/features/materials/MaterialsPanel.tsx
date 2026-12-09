import React, { useState } from 'react';
import { AttachmentMeta, MaterialTest, StudyMaterial } from '@shared/types/content';
import { NetworkSnapshot } from '@shared/types/ipc';
import { MaterialEditorModal } from './MaterialEditorModal';
import { PdfBookReader } from './PdfBookReader';
import { TestEditorModal } from '../tests/TestEditorModal';
import { TestRunnerModal } from '../tests/TestRunnerModal';

interface MaterialsPanelProps {
  snapshot: NetworkSnapshot;
  onUpdate: (newSnapshot: NetworkSnapshot) => void;
}

export function MaterialsPanel({
  snapshot,
  onUpdate,
}: MaterialsPanelProps): React.ReactElement {
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [openedMaterial, setOpenedMaterial] = useState<StudyMaterial | null>(null);
  const [readingBook, setReadingBook] = useState<{ pdf: AttachmentMeta; title: string } | null>(null);
  const [runningTest, setRunningTest] = useState<MaterialTest | null>(null);
  const [testEditor, setTestEditor] = useState<{
    open: boolean;
    material: StudyMaterial | null;
    test: MaterialTest | null;
  }>({ open: false, material: null, test: null });
  const [editorState, setEditorState] = useState<{
    open: boolean;
    material: StudyMaterial | null;
  }>({ open: false, material: null });

  const me = snapshot.localUser;
  const isVerified = Boolean(me?.isVerified);
  const isOwner = snapshot.localRole === 'OWNER';
  const isAdmin = snapshot.localRole === 'ADMIN';
  const isTeacher = snapshot.localRole === 'TEACHER';

  if (!isVerified) {
    return (
      <div style={{ padding: '2rem', background: '#fef3c7', color: '#92400e', borderRadius: '10px' }}>
        <strong>Ожидание подтверждения учётной записи:</strong> Администратор или Владелец должен проверить вашу анкету, прежде чем откроется доступ к учебным пособиям.
      </div>
    );
  }

  const allowedSubjectsForCreate = isOwner || isAdmin
    ? snapshot.subjects
    : snapshot.subjects.filter((s) => me?.assignedSubjectIds.includes(s.id));

  const canCreateAny = allowedSubjectsForCreate.length > 0;
  const pendingProposals = (snapshot.proposals ?? []).filter((p) => p.status === 'PENDING');
  const pendingTestProposals = (snapshot.testProposals ?? []).filter((p) => p.status === 'PENDING');

  const canEditMaterial = (mat: StudyMaterial): boolean => {
    if (isOwner || isAdmin) return true;
    return isTeacher && Boolean(me?.assignedSubjectIds.includes(mat.subjectId));
  };

  const visibleMaterials = (snapshot.materials ?? []).filter((m) => {
    const matchesSubject = selectedSubjectId === 'ALL' || m.subjectId === selectedSubjectId;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      m.title.toLowerCase().includes(q) ||
      m.contentMarkdown.toLowerCase().includes(q);
    return matchesSubject && matchesQuery;
  });

  const handleReview = async (id: string, decision: 'APPROVED' | 'REJECTED'): Promise<void> => {
    const updated = await window.electronAPI.reviewMaterialProposal(id, decision);
    onUpdate(updated);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Очередь премодерации для Владельцев */}
      {isOwner && pendingProposals.length > 0 && (
        <section style={{ background: '#fffbeb', padding: '1.25rem', borderRadius: '10px', border: '1px solid #fcd34d' }}>
          <h3 style={{ marginTop: 0, color: '#92400e' }}>
            Запросы на изменение пособий от Администраторов ({pendingProposals.length})
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {pendingProposals.map((prop) => {
              const subj = snapshot.subjects.find((s) => s.id === prop.subjectId);
              return (
                <div key={prop.id} style={{ background: '#fff', padding: '1rem', borderRadius: '8px', border: '1px solid #fde68a' }}>
                  <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                    Предмет: <strong>{subj?.title ?? 'Неизвестен'}</strong> • {prop.materialId ? 'Правка существующего' : 'Новое пособие'}
                  </div>
                  <h4 style={{ margin: '0.35rem 0' }}>{prop.proposedTitle}</h4>
                  <p style={{ margin: '0.35rem 0', fontSize: '0.9rem', whiteSpace: 'pre-wrap', color: '#334155' }}>
                    {prop.proposedContentMarkdown}
                  </p>
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem' }}>
                    <button
                      type="button"
                      onClick={() => void handleReview(prop.id, 'APPROVED')}
                      style={{ padding: '0.45rem 0.9rem', borderRadius: '6px', border: 'none', background: '#16a34a', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
                    >
                      Одобрить и опубликовать
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReview(prop.id, 'REJECTED')}
                      style={{ padding: '0.45rem 0.9rem', borderRadius: '6px', border: '1px solid #fca5a5', background: '#fef2f2', color: '#b91c1c', cursor: 'pointer' }}
                    >
                      Отклонить
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {/* Очередь премодерации тестов от Администраторов */}
      {isOwner && pendingTestProposals.length > 0 && (
        <section style={{ background: '#eff6ff', padding: '1.25rem', borderRadius: '10px', border: '1px solid #93c5fd' }}>
          <h3 style={{ marginTop: 0, color: '#1e40af' }}>
            Запросы на тесты от Администраторов ({pendingTestProposals.length})
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {pendingTestProposals.map((tp) => (
              <div key={tp.id} style={{ background: '#fff', padding: '0.9rem', borderRadius: '8px', border: '1px solid #bfdbfe', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>{tp.proposedTitle}</strong>
                  <div style={{ fontSize: '0.82rem', color: '#475569' }}>
                    Вопросов в тесте: {tp.proposedQuestions.length}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    type="button"
                    onClick={() => void window.electronAPI.reviewTestProposal(tp.id, 'APPROVED').then(onUpdate)}
                    style={{ padding: '0.4rem 0.85rem', borderRadius: '6px', border: 'none', background: '#16a34a', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Одобрить тест
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.electronAPI.reviewTestProposal(tp.id, 'REJECTED').then(onUpdate)}
                    style={{ padding: '0.4rem 0.85rem', borderRadius: '6px', border: '1px solid #fca5a5', background: '#fef2f2', color: '#b91c1c', cursor: 'pointer' }}
                  >
                    Отклонить
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Панель фильтра по предметам и кнопка создания */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setSelectedSubjectId('ALL')}
            className={selectedSubjectId === 'ALL' ? 'edu-btn edu-btn-primary' : 'edu-btn edu-btn-secondary'}
            style={{ borderRadius: '999px', padding: '0.4rem 0.95rem', fontSize: '0.84rem' }}
          >
            Все предметы
          </button>
          {snapshot.subjects.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSelectedSubjectId(s.id)}
              className={selectedSubjectId === s.id ? 'edu-btn edu-btn-primary' : 'edu-btn edu-btn-secondary'}
              style={{ borderRadius: '999px', padding: '0.4rem 0.95rem', fontSize: '0.84rem' }}
            >
              {s.title}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск пособия..."
            className="edu-input"
            style={{ width: '220px', padding: '0.45rem 0.75rem', fontSize: '0.84rem' }}
          />
          {canCreateAny && (
            <button
              type="button"
              onClick={() => setEditorState({ open: true, material: null })}
              className="edu-btn edu-btn-primary"
            >
              {isAdmin && !isOwner ? '+ Предложить пособие' : '+ Добавить пособие'}
            </button>
          )}
        </div>
      </div>

      {/* Список пособий (Сетка карточек) */}
      {visibleMaterials.length === 0 ? (
        <div className="edu-card" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          Учебных пособий в выбранном разделе пока нет.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(420px, 1fr))', gap: '1rem' }}>
          {visibleMaterials.map((mat) => {
            const subj = snapshot.subjects.find((s) => s.id === mat.subjectId);
            const matTest = (snapshot.tests ?? []).find((t) => t.materialId === mat.id) ?? null;
            const testResult = matTest ? snapshot.testResults?.[matTest.id] : undefined;
            return (
              <div key={mat.id} className="edu-card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1rem' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '2px 8px', borderRadius: '6px', background: 'var(--accent-soft)', color: 'var(--accent-primary)' }}>
                        {subj?.title}
                      </span>
                      {testResult && (
                        <span style={{ fontSize: '0.73rem', fontWeight: 700, padding: '2px 8px', borderRadius: '6px', background: 'rgba(22, 163, 74, 0.16)', color: '#16a34a' }}>
                          Сдано: {testResult.bestScore}/{testResult.total}
                        </span>
                      )}
                    </div>
                    {canEditMaterial(mat) && (
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          onClick={() => setTestEditor({ open: true, material: mat, test: matTest })}
                          className="edu-btn edu-btn-secondary"
                          style={{ padding: '0.28rem 0.6rem', fontSize: '0.76rem' }}
                        >
                          {matTest ? 'Тест' : '+ Тест'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditorState({ open: true, material: mat })}
                          className="edu-btn edu-btn-secondary"
                          style={{ padding: '0.28rem 0.6rem', fontSize: '0.76rem' }}
                        >
                          {isAdmin && !isOwner ? 'Правка' : 'Изменить'}
                        </button>
                        {(!isAdmin || isOwner) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm(`Удалить пособие «${mat.title}» у всех участников сети?`)) {
                                void window.electronAPI.deleteMaterial(mat.id).then(onUpdate);
                              }
                            }}
                            className="edu-btn edu-btn-secondary"
                            style={{ padding: '0.28rem 0.55rem', fontSize: '0.76rem', color: '#ef4444' }}
                            title="Удалить пособие"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <h3 style={{ margin: '0.3rem 0', fontSize: '1.1rem', color: 'var(--text-primary)' }}>{mat.title}</h3>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    Обновлено: {new Date(mat.updatedAt).toLocaleDateString('ru-RU')} • Доп. файлов: {mat.attachments.length}
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {mat.bookPdf && (
                      <button
                        type="button"
                        onClick={() => setReadingBook({ pdf: mat.bookPdf!, title: mat.title })}
                        className="edu-btn edu-btn-primary"
                        style={{ flex: 1 }}
                      >
                        Открыть пособие
                      </button>
                    )}
                    {matTest && (
                      <button
                        type="button"
                        onClick={() => setRunningTest(matTest)}
                        className="edu-btn edu-btn-secondary"
                        style={{ flex: 1 }}
                      >
                        Пройти тест ({matTest.questions.length})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setOpenedMaterial(openedMaterial?.id === mat.id ? null : mat)}
                      className="edu-btn edu-btn-secondary"
                    >
                      {openedMaterial?.id === mat.id ? 'Свернуть' : 'Инфо'}
                    </button>
                  </div>

                  {openedMaterial?.id === mat.id && (
                    <div style={{ marginTop: '0.9rem', paddingTop: '0.9rem', borderTop: '1px solid var(--border-light)' }}>
                      <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                        {mat.contentMarkdown}
                      </div>
                      {mat.attachments.length > 0 && (
                        <div style={{ marginTop: '0.75rem', display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                          {mat.attachments.map((att) => (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => void window.electronAPI.openAttachment(att)}
                              className="edu-btn edu-btn-secondary"
                              style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem' }}
                            >
                              {att.fileName}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editorState.open && (
        <MaterialEditorModal
          subjects={editorState.material ? snapshot.subjects : allowedSubjectsForCreate}
          existingMaterial={editorState.material}
          isAdminProposalMode={isAdmin && !isOwner}
          onClose={() => setEditorState({ open: false, material: null })}
          onSaved={onUpdate}
        />
      )}

      {readingBook && (
        <PdfBookReader
          bookPdf={readingBook.pdf}
          title={readingBook.title}
          onClose={() => setReadingBook(null)}
        />
      )}

      {testEditor.open && testEditor.material && (
        <TestEditorModal
          material={testEditor.material}
          existingTest={testEditor.test}
          isAdminProposalMode={isAdmin && !isOwner}
          onClose={() => setTestEditor({ open: false, material: null, test: null })}
          onSaved={onUpdate}
        />
      )}

      {runningTest && (
        <TestRunnerModal
          test={runningTest}
          onClose={() => setRunningTest(null)}
          onCompleted={onUpdate}
        />
      )}
    </div>
  );
}

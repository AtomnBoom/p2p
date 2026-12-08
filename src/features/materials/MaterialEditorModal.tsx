import React, { useState } from 'react';
import { AttachmentMeta, StudyMaterial, Subject } from '@shared/types/content';
import { NetworkSnapshot } from '@shared/types/ipc';

interface MaterialEditorModalProps {
  subjects: Subject[];
  existingMaterial: StudyMaterial | null;
  isAdminProposalMode: boolean;
  onClose: () => void;
  onSaved: (snapshot: NetworkSnapshot) => void;
}

export function MaterialEditorModal({
  subjects,
  existingMaterial,
  isAdminProposalMode,
  onClose,
  onSaved,
}: MaterialEditorModalProps): React.ReactElement {
  const [subjectId, setSubjectId] = useState(
    existingMaterial?.subjectId ?? subjects[0]?.id ?? ''
  );
  const [title, setTitle] = useState(existingMaterial?.title ?? '');
  const [contentMarkdown, setContentMarkdown] = useState(
    existingMaterial?.contentMarkdown ?? ''
  );
  const [bookPdf, setBookPdf] = useState<AttachmentMeta | null>(
    existingMaterial?.bookPdf ?? null
  );
  const [attachments, setAttachments] = useState<AttachmentMeta[]>(
    existingMaterial?.attachments ?? []
  );
  const [error, setError] = useState<string | null>(null);

  const handlePickBook = async (): Promise<void> => {
    const picked = await window.electronAPI.pickPdfBook();
    if (picked) setBookPdf(picked);
  };

  const handleAttach = async (): Promise<void> => {
    const added = await window.electronAPI.pickAndAttachFiles();
    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added]);
    }
  };

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!subjectId || !title.trim()) return;
    setError(null);
    try {
      const updated = await window.electronAPI.saveMaterialOrProposal({
        materialId: existingMaterial?.id ?? null,
        subjectId,
        title,
        contentMarkdown,
        bookPdf,
        attachments,
      });
      onSaved(updated);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ошибка сохранения пособия');
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }}>
      <form onSubmit={handleSubmit} style={{ background: '#fff', padding: '1.5rem', borderRadius: '12px', width: '100%', maxWidth: '640px', display: 'flex', flexDirection: 'column', gap: '0.85rem', maxHeight: '90vh', overflowY: 'auto' }}>
        <h3 style={{ margin: 0 }}>
          {existingMaterial ? 'Редактирование пособия' : 'Новое учебное пособие'}
          {isAdminProposalMode && ' (Запрос на одобрение Владельцу)'}
        </h3>

        {isAdminProposalMode && (
          <div style={{ padding: '0.6rem', background: '#fef3c7', color: '#92400e', borderRadius: '6px', fontSize: '0.85rem' }}>
            Вы вошли как Администратор: изменения сохранятся как запрос и станут видны курсантам только после одобрения Владельцем.
          </div>
        )}

        <select
          value={subjectId}
          disabled={Boolean(existingMaterial)}
          onChange={(e) => setSubjectId(e.target.value)}
          style={{ padding: '0.6rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
          required
        >
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>{s.title}</option>
          ))}
        </select>

        <input
          type="text"
          placeholder="Заголовок темы / пособия"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          style={{ padding: '0.6rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 600 }}
          required
        />

        <textarea
          rows={8}
          placeholder="Текст учебного пособия..."
          value={contentMarkdown}
          onChange={(e) => setContentMarkdown(e.target.value)}
          style={{ padding: '0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontFamily: 'inherit' }}
          required
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <button type="button" onClick={() => void handlePickBook()} style={{ padding: '0.45rem 0.85rem', borderRadius: '6px', border: '1px solid #2563eb', background: '#eff6ff', color: '#1d4ed8', fontWeight: 600, cursor: 'pointer' }}>
              📖 {bookPdf ? 'Заменить PDF-файл пособия' : 'Загрузить PDF-файл пособия'}
            </button>
            {bookPdf && <span style={{ fontSize: '0.85rem', color: '#166534', fontWeight: 600 }}>✓ {bookPdf.fileName}</span>}
          </div>

          <button type="button" onClick={() => void handleAttach()} style={{ alignSelf: 'flex-start', padding: '0.45rem 0.85rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer' }}>
            + Прикрепить доп. материалы
          </button>
          {attachments.length > 0 && (
            <div style={{ marginTop: '0.5rem', display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {attachments.map((att) => (
                <span key={att.id} style={{ padding: '3px 8px', background: '#e2e8f0', borderRadius: '4px', fontSize: '0.8rem' }}>
                  {att.fileName} ({Math.round(att.sizeBytes / 1024)} КБ)
                </span>
              ))}
            </div>
          )}
        </div>

        {error && <div style={{ color: '#991b1b', background: '#fee2e2', padding: '0.6rem', borderRadius: '6px' }}>{error}</div>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button type="button" onClick={onClose} style={{ padding: '0.55rem 1rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff' }}>Отмена</button>
          <button type="submit" style={{ padding: '0.55rem 1.2rem', borderRadius: '6px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 600 }}>
            {isAdminProposalMode ? 'Отправить на одобрение' : 'Опубликовать'}
          </button>
        </div>
      </form>
    </div>
  );
}

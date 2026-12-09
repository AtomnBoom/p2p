import React, { useState } from 'react';
import { NetworkSnapshot } from '@shared/types/ipc';
import { UserAccount, UserProfileData } from '@shared/types/user';
import { UserTelemetryModal } from './UserTelemetryModal';

interface GovernancePanelProps {
  snapshot: NetworkSnapshot;
  onUpdate: (newSnapshot: NetworkSnapshot) => void;
}

export function GovernancePanel({
  snapshot,
  onUpdate,
}: GovernancePanelProps): React.ReactElement {
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [inspectingUser, setInspectingUser] = useState<UserAccount | null>(null);
  const [editForm, setEditForm] = useState<UserProfileData>({
    fullName: '',
    groupOrDepartment: '',
    rankOrPosition: '',
    additionalInfo: '',
  });

  const [subjectTitle, setSubjectTitle] = useState('');
  const [subjectDesc, setSubjectDesc] = useState('');
  const [error, setError] = useState<string | null>(null);

  const isOwner = snapshot.localRole === 'OWNER';
  const canManage = isOwner || snapshot.localRole === 'ADMIN';
  const canGrantMoreOwners = snapshot.ownersCount < snapshot.maxOwners;

  const openEditModal = (user: UserAccount): void => {
    setEditingUser(user);
    setEditForm({
      fullName: user.profile.fullName,
      groupOrDepartment: user.profile.groupOrDepartment,
      rankOrPosition: user.profile.rankOrPosition,
      additionalInfo: user.profile.additionalInfo ?? '',
    });
  };

  const handleSaveUserVerification = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!editingUser) return;
    setError(null);
    try {
      const updated = await window.electronAPI.verifyAndUpdateUser(editingUser.pubKey, {
        fullName: editForm.fullName.trim(),
        groupOrDepartment: editForm.groupOrDepartment.trim(),
        rankOrPosition: editForm.rankOrPosition.trim(),
        ...(editForm.additionalInfo?.trim()
          ? { additionalInfo: editForm.additionalInfo.trim() }
          : {}),
      });
      onUpdate(updated);
      setEditingUser(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ошибка подтверждения анкеты');
    }
  };

  const handleAction = async (fn: () => Promise<NetworkSnapshot>): Promise<void> => {
    setError(null);
    try {
      const updated = await fn();
      onUpdate(updated);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ошибка выполнения операции');
    }
  };

  const handleCreateSubject = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!subjectTitle.trim()) return;
    await handleAction(() => window.electronAPI.createSubject(subjectTitle, subjectDesc));
    setSubjectTitle('');
    setSubjectDesc('');
  };

  const handleSimulateStudent = async (): Promise<void> => {
    const idx = snapshot.users.length + 1;
    await handleAction(() =>
      window.electronAPI.simulateIncomingUser({
        fullName: `Участник Тестовый №${idx}`,
        groupOrDepartment: `Группа 30${idx}`,
        rankOrPosition: idx % 2 === 0 ? 'Преподаватель' : 'Курсант',
        additionalInfo: 'Сгенерирован для проверки ролевой модели',
      })
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {error && (
        <div style={{ padding: '0.85rem', background: '#fee2e2', color: '#991b1b', borderRadius: '8px' }}>
          {error}
        </div>
      )}

      <section className="edu-card" style={{ padding: '1.35rem' }}>
        <h3 style={{ marginTop: 0 }}>Учебные предметы ({snapshot.subjects.length})</h3>
        {canManage && (
          <form onSubmit={handleCreateSubject} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
            <input
              type="text"
              placeholder="Название предмета (напр. Тактика)"
              value={subjectTitle}
              onChange={(e) => setSubjectTitle(e.target.value)}
              style={{ flex: 1, padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
              required
            />
            <input
              type="text"
              placeholder="Краткое описание"
              value={subjectDesc}
              onChange={(e) => setSubjectDesc(e.target.value)}
              style={{ flex: 1, padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
            />
            <button
              type="submit"
              style={{
                padding: '0.5rem 1rem',
                borderRadius: '6px',
                border: 'none',
                background: '#0f172a',
                color: '#fff',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              Добавить предмет
            </button>
          </form>
        )}

        {snapshot.subjects.length === 0 ? (
          <p style={{ color: '#64748b', margin: 0 }}>Предметы пока не созданы.</p>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            {snapshot.subjects.map((subj) => (
              <span
                key={subj.id}
                style={{
                  padding: '0.4rem 0.75rem',
                  background: '#e2e8f0',
                  borderRadius: '6px',
                  fontSize: '0.9rem',
                  fontWeight: 600,
                }}
              >
                {subj.title}
              </span>
            ))}
          </div>
        )}
      </section>
      <section className="edu-card" style={{ padding: '1.35rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <div>
            <h3 style={{ margin: 0 }}>Участники сети и управление правами</h3>
            <span style={{ fontSize: '0.85rem', color: '#475569' }}>
              Владельцев: <strong>{snapshot.ownersCount} / {snapshot.maxOwners}</strong>{' '}
              {!canGrantMoreOwners && '(достигнут лимит — доступна только передача прав)'}
            </span>
          </div>
          {import.meta.env.DEV && (
            <button
              type="button"
              onClick={handleSimulateStudent}
              className="edu-btn edu-btn-secondary"
              style={{ borderStyle: 'dashed', fontSize: '0.82rem' }}
            >
              + Симулировать заявку (Debug)
            </button>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {snapshot.users.map((user) => {
            const isSelf = user.pubKey === snapshot.localUser?.pubKey;
            return (
              <div
                key={user.pubKey}
                style={{
                  background: 'var(--bg-subtle)',
                  padding: '1rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border-light)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '1rem',
                }}
              >
                <div
                  onClick={() => canManage && setInspectingUser(user)}
                  style={{ cursor: canManage ? 'pointer' : 'default', flex: 1 }}
                  title={canManage ? 'Нажмите, чтобы открыть историю устройств и IP-адресов' : undefined}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <strong>{user.profile.fullName}</strong>
                    {isSelf && <span style={{ fontSize: '0.75rem', color: '#2563eb' }}>(Вы)</span>}
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: '999px',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        background:
                          user.role === 'OWNER'
                            ? '#fef3c7'
                            : user.role === 'ADMIN'
                              ? '#dbeafe'
                              : user.role === 'TEACHER'
                                ? '#dcfce7'
                                : user.role === 'PENDING'
                                  ? '#fee2e2'
                                  : '#f1f5f9',
                        color:
                          user.role === 'OWNER'
                            ? '#92400e'
                            : user.role === 'ADMIN'
                              ? '#1e40af'
                              : user.role === 'TEACHER'
                                ? '#166534'
                                : user.role === 'PENDING'
                                  ? '#991b1b'
                                  : '#334155',
                      }}
                    >
                      {user.role}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                    @{user.login} • {user.profile.rankOrPosition} • {user.profile.groupOrDepartment}
                    {user.profile.additionalInfo ? ` • ${user.profile.additionalInfo}` : ''}
                  </div>
                  {canManage && user.devices && user.devices.length > 0 && (
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                      Устройство: <strong>{user.devices.at(0)?.hostname}</strong> • Локальный IP: <code>{user.devices.at(0)?.localIp}</code> (нажмите для деталей)
                    </div>
                  )}

                  {user.isVerified && user.role !== 'OWNER' && user.role !== 'ADMIN' && snapshot.subjects.length > 0 && canManage && (
                    <div style={{ marginTop: '0.5rem', display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Предметы:</span>
                      {snapshot.subjects.map((subj) => {
                        const assigned = user.assignedSubjectIds.includes(subj.id);
                        return (
                          <button
                            key={subj.id}
                            type="button"
                            onClick={() =>
                              handleAction(() =>
                                window.electronAPI.assignTeacherSubject(
                                  user.pubKey,
                                  subj.id,
                                  assigned ? 'REMOVE' : 'ASSIGN'
                                )
                              )
                            }
                            style={{
                              padding: '2px 8px',
                              fontSize: '0.75rem',
                              borderRadius: '4px',
                              border: '1px solid #cbd5e1',
                              background: assigned ? '#16a34a' : '#f8fafc',
                              color: assigned ? '#fff' : '#334155',
                              cursor: 'pointer',
                            }}
                          >
                            {assigned ? `✓ ${subj.title}` : `+ ${subj.title}`}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                {canManage && !isSelf && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', minWidth: '210px' }}>
                    <button
                      type="button"
                      onClick={() => openEditModal(user)}
                      style={{
                        padding: '0.4rem 0.65rem',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        background: user.isVerified ? '#f8fafc' : '#2563eb',
                        color: user.isVerified ? '#0f172a' : '#fff',
                        cursor: 'pointer',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                      }}
                    >
                      {user.isVerified ? 'Редактировать анкету' : 'Проверить и подтвердить'}
                    </button>

                    {isOwner && user.isVerified && user.role !== 'OWNER' && (
                      <>
                        {user.role !== 'ADMIN' ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleAction(() => window.electronAPI.setAdminStatus(user.pubKey, 'GRANT'))
                            }
                            style={{
                              padding: '0.4rem 0.65rem',
                              borderRadius: '6px',
                              border: '1px solid #93c5fd',
                              background: '#eff6ff',
                              color: '#1d4ed8',
                              cursor: 'pointer',
                              fontSize: '0.8rem',
                            }}
                          >
                            Назначить Админом
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={!canGrantMoreOwners}
                              onClick={() =>
                                handleAction(() => window.electronAPI.grantCoOwner(user.pubKey))
                              }
                              style={{
                                padding: '0.4rem 0.65rem',
                                borderRadius: '6px',
                                border: '1px solid #fcd34d',
                                background: canGrantMoreOwners ? '#fef3c7' : '#f1f5f9',
                                color: canGrantMoreOwners ? '#92400e' : '#94a3b8',
                                cursor: canGrantMoreOwners ? 'pointer' : 'not-allowed',
                                fontSize: '0.8rem',
                                fontWeight: 600,
                              }}
                            >
                              Назначить совладельцем ({snapshot.ownersCount}/{snapshot.maxOwners})
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleAction(() => window.electronAPI.transferOwnership(user.pubKey))
                              }
                              style={{
                                padding: '0.4rem 0.65rem',
                                borderRadius: '6px',
                                border: '1px solid #f59e0b',
                                background: '#fffbeb',
                                color: '#b45309',
                                cursor: 'pointer',
                                fontSize: '0.8rem',
                              }}
                            >
                              Передать права владельца
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleAction(() => window.electronAPI.setAdminStatus(user.pubKey, 'REVOKE'))
                              }
                              style={{
                                padding: '0.35rem 0.65rem',
                                borderRadius: '6px',
                                border: '1px solid #fecaca',
                                background: '#fef2f2',
                                color: '#b91c1c',
                                cursor: 'pointer',
                                fontSize: '0.75rem',
                              }}
                            >
                              Снять права Админа
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {editingUser && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
          }}
        >
          <form
            onSubmit={handleSaveUserVerification}
            style={{
              background: '#fff',
              padding: '1.5rem',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '460px',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
          >
            <h3 style={{ margin: 0 }}>Проверка и дополнение анкеты</h3>
            <input
              type="text"
              value={editForm.fullName}
              onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
              placeholder="ФИО"
              style={{ padding: '0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
              required
            />
            <input
              type="text"
              value={editForm.groupOrDepartment}
              onChange={(e) => setEditForm({ ...editForm, groupOrDepartment: e.target.value })}
              placeholder="Группа / подразделение"
              style={{ padding: '0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
              required
            />
            <input
              type="text"
              value={editForm.rankOrPosition}
              onChange={(e) => setEditForm({ ...editForm, rankOrPosition: e.target.value })}
              placeholder="Звание / должность"
              style={{ padding: '0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
              required
            />
            <input
              type="text"
              value={editForm.additionalInfo ?? ''}
              onChange={(e) => setEditForm({ ...editForm, additionalInfo: e.target.value })}
              placeholder="Дополнительная информация"
              style={{ padding: '0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                style={{ padding: '0.5rem 1rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff' }}
              >
                Отмена
              </button>
              <button
                type="submit"
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '6px',
                  border: 'none',
                  background: '#2563eb',
                  color: '#fff',
                  fontWeight: 600,
                }}
              >
                Сохранить и подтвердить
              </button>
            </div>
          </form>
        </div>
      )}

      {inspectingUser && canManage && (
        <UserTelemetryModal
          user={inspectingUser}
          allUsers={snapshot.users}
          onClose={() => setInspectingUser(null)}
        />
      )}
    </div>
  );
}

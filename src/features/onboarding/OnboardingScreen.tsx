import React, { useState } from 'react';
import { NetworkSnapshot } from '@shared/types/ipc';
import { UserProfileData } from '@shared/types/user';

interface OnboardingScreenProps {
  localPubKey: string;
  onComplete: (snapshot: NetworkSnapshot) => void;
}

export function OnboardingScreen({
  localPubKey,
  onComplete,
}: OnboardingScreenProps): React.ReactElement {
  const [mode, setMode] = useState<'join' | 'restore' | 'create'>('join');
  const [networkName, setNetworkName] = useState('Кафедральный учебный комплекс');
  const [inviteCode, setInviteCode] = useState('');
  const [backupKey, setBackupKey] = useState('');

  const [fullName, setFullName] = useState('');
  const [groupOrDepartment, setGroupOrDepartment] = useState('');
  const [rankOrPosition, setRankOrPosition] = useState('');
  const [additionalInfo, setAdditionalInfo] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      if (mode === 'restore') {
        if (!backupKey.trim()) {
          throw new Error('Вставьте резервную копию вашего личного ключа доступа');
        }
        const snapshot = await window.electronAPI.importKeyBackup(backupKey.trim());
        onComplete(snapshot);
        return;
      }

      if (!fullName.trim() || !groupOrDepartment.trim() || !rankOrPosition.trim()) {
        throw new Error('Заполните обязательные поля: ФИО, Группа/подразделение и Звание/должность');
      }

      const profile: UserProfileData = {
        fullName: fullName.trim(),
        groupOrDepartment: groupOrDepartment.trim(),
        rankOrPosition: rankOrPosition.trim(),
        ...(additionalInfo.trim() ? { additionalInfo: additionalInfo.trim() } : {}),
      };

      const snapshot =
        mode === 'create'
          ? await window.electronAPI.createNetwork(networkName.trim(), profile)
          : await window.electronAPI.joinNetwork(inviteCode.trim(), profile);
      onComplete(snapshot);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ошибка входа в сеть');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem 1rem', background: 'var(--bg-app)' }}>
      <div className="edu-card" style={{ width: '100%', maxWidth: '540px', padding: '2rem' }}>
        <div style={{ marginBottom: '1.4rem' }}>
          <div style={{ display: 'inline-block', padding: '0.25rem 0.65rem', borderRadius: '999px', background: 'var(--accent-soft)', color: 'var(--accent-primary)', fontSize: '0.74rem', fontWeight: 700, marginBottom: '0.5rem' }}>
            ЗАЩИЩЁННАЯ P2P-ПЛАТФОРМА (AES-256 + ED25519)
          </div>
          <h1 style={{ margin: '0 0 0.35rem 0', fontSize: '1.45rem' }}>
            {mode === 'create'
              ? 'Развёртывание новой сети (Владелец)'
              : mode === 'restore'
                ? 'Вход в существующую учётную запись'
                : 'Регистрация и вход в сеть'}
          </h1>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Криптографический отпечаток узла:{' '}
            <code style={{ background: 'var(--bg-subtle)', padding: '2px 6px', borderRadius: '4px' }}>
              {localPubKey.slice(0, 14)}...{localPubKey.slice(-6)}
            </code>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem', background: 'var(--bg-subtle)', padding: '0.3rem', borderRadius: '12px', marginBottom: '1.4rem', border: '1px solid var(--border-light)' }}>
          <button
            type="button"
            onClick={() => setMode('join')}
            className={mode === 'join' ? 'edu-btn edu-btn-primary' : 'edu-btn'}
            style={{ background: mode === 'join' ? undefined : 'transparent', color: mode === 'join' ? undefined : 'var(--text-secondary)' }}
          >
            Подать заявку по коду
          </button>
          <button
            type="button"
            onClick={() => setMode('restore')}
            className={mode === 'restore' ? 'edu-btn edu-btn-primary' : 'edu-btn'}
            style={{ background: mode === 'restore' ? undefined : 'transparent', color: mode === 'restore' ? undefined : 'var(--text-secondary)' }}
          >
            Войти по ключу (Ed25519)
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {mode === 'restore' ? (
            <div>
              <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--text-secondary)' }}>
                Резервная копия личного ключа доступа *
              </label>
              <textarea
                rows={4}
                value={backupKey}
                onChange={(e) => setBackupKey(e.target.value)}
                placeholder="Вставьте сохранённый ранее ключ профиля..."
                className="edu-input"
                required
              />
            </div>
          ) : (
            <>
              {mode === 'create' ? (
                <div>
                  <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                    Название создаваемой сети *
                  </label>
                  <input
                    type="text"
                    value={networkName}
                    onChange={(e) => setNetworkName(e.target.value)}
                    className="edu-input"
                    required
                  />
                </div>
              ) : (
                <div>
                  <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                    Код приглашения в сеть *
                  </label>
                  <textarea
                    rows={3}
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="Вставьте код приглашения, полученный от владельца или администратора..."
                    className="edu-input"
                    required
                  />
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                  ФИО *
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Иванов Иван Иванович"
                  className="edu-input"
                  required
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                    Группа / подразделение *
                  </label>
                  <input
                    type="text"
                    value={groupOrDepartment}
                    onChange={(e) => setGroupOrDepartment(e.target.value)}
                    placeholder="Группа 302"
                    className="edu-input"
                    required
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                    Звание / должность *
                  </label>
                  <input
                    type="text"
                    value={rankOrPosition}
                    onChange={(e) => setRankOrPosition(e.target.value)}
                    placeholder="Курсант / Преподаватель"
                    className="edu-input"
                    required
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                  Дополнительная информация
                </label>
                <input
                  type="text"
                  value={additionalInfo}
                  onChange={(e) => setAdditionalInfo(e.target.value)}
                  placeholder="Необязательно"
                  className="edu-input"
                />
              </div>
            </>
          )}

          {error && (
            <div style={{ padding: '0.75rem', background: 'rgba(220, 38, 38, 0.14)', color: '#ef4444', borderRadius: '8px', fontSize: '0.86rem' }}>
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="edu-btn edu-btn-primary"
            style={{ width: '100%', padding: '0.8rem', fontSize: '0.95rem', marginTop: '0.35rem' }}
          >
            {submitting
              ? 'Криптографическая проверка...'
              : mode === 'restore'
                ? 'Войти в учётную запись'
                : mode === 'create'
                  ? 'Инициализировать сеть (Владелец)'
                  : 'Отправить заявку на вступление'}
          </button>
        </form>

        {import.meta.env.DEV && (
          <div style={{ marginTop: '1.25rem', paddingTop: '0.85rem', borderTop: '1px solid var(--border-light)', textAlign: 'center' }}>
            {mode !== 'create' ? (
              <button
                type="button"
                onClick={() => setMode('create')}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '0.76rem', cursor: 'pointer' }}
              >
                [Debug] Первичная инициализация первого Владельца
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setMode('join')}
                style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', fontSize: '0.8rem', cursor: 'pointer' }}
              >
                ← Вернуться ко входу
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

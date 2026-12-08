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
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [networkName, setNetworkName] = useState('Кафедральный учебный комплекс');
  const [inviteCode, setInviteCode] = useState('');

  const [fullName, setFullName] = useState('');
  const [groupOrDepartment, setGroupOrDepartment] = useState('');
  const [rankOrPosition, setRankOrPosition] = useState('');
  const [additionalInfo, setAdditionalInfo] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!fullName.trim() || !groupOrDepartment.trim() || !rankOrPosition.trim()) {
      setError('Заполните обязательные поля: ФИО, Группа/подразделение и Звание/должность');
      return;
    }

    setSubmitting(true);
    setError(null);

    const profile: UserProfileData = {
      fullName: fullName.trim(),
      groupOrDepartment: groupOrDepartment.trim(),
      rankOrPosition: rankOrPosition.trim(),
      ...(additionalInfo.trim() ? { additionalInfo: additionalInfo.trim() } : {}),
    };

    try {
      const snapshot =
        mode === 'create'
          ? await window.electronAPI.createNetwork(networkName.trim(), profile)
          : await window.electronAPI.joinNetwork(inviteCode.trim(), profile);
      onComplete(snapshot);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ошибка инициализации сети');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem 1rem', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #1e3a8a 100%)' }}>
      <div className="edu-card" style={{ width: '100%', maxWidth: '540px', padding: '2rem', boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'inline-block', padding: '0.25rem 0.65rem', borderRadius: '999px', background: 'var(--accent-soft)', color: 'var(--accent-primary)', fontSize: '0.75rem', fontWeight: 700, marginBottom: '0.5rem' }}>
            ДЕЦЕНТРАЛИЗОВАННАЯ P2P-ПЛАТФОРМА
          </div>
          <h1 style={{ margin: '0 0 0.4rem 0', fontSize: '1.5rem', letterSpacing: '-0.02em' }}>
            Инициализация учебного узла
          </h1>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            Идентификатор узла (Ed25519):{' '}
            <code style={{ background: 'var(--bg-subtle)', padding: '2px 6px', borderRadius: '4px', border: '1px solid var(--border-light)', color: 'var(--text-primary)' }}>
              {localPubKey.slice(0, 14)}...{localPubKey.slice(-6)}
            </code>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem', background: 'var(--bg-app)', padding: '0.3rem', borderRadius: '12px', marginBottom: '1.5rem' }}>
          <button
            type="button"
            onClick={() => setMode('create')}
            style={{
              padding: '0.6rem',
              borderRadius: '9px',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.88rem',
              background: mode === 'create' ? '#ffffff' : 'transparent',
              color: mode === 'create' ? 'var(--text-primary)' : 'var(--text-secondary)',
              boxShadow: mode === 'create' ? 'var(--shadow-sm)' : 'none',
            }}
          >
            Создать сеть (Владелец)
          </button>
          <button
            type="button"
            onClick={() => setMode('join')}
            style={{
              padding: '0.6rem',
              borderRadius: '9px',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.88rem',
              background: mode === 'join' ? '#ffffff' : 'transparent',
              color: mode === 'join' ? 'var(--text-primary)' : 'var(--text-secondary)',
              boxShadow: mode === 'join' ? 'var(--shadow-sm)' : 'none',
            }}
          >
            Войти по коду сети
          </button>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
          {mode === 'create' ? (
            <div>
              <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                Название образовательной сети *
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

          {error && (
            <div style={{ padding: '0.75rem', background: 'var(--danger-soft)', color: 'var(--danger)', borderRadius: '8px', fontSize: '0.88rem' }}>
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="edu-btn edu-btn-primary"
            style={{ width: '100%', padding: '0.8rem', fontSize: '0.96rem', marginTop: '0.35rem' }}
          >
            {submitting
              ? 'Криптографическая инициализация...'
              : mode === 'create'
                ? 'Создать сеть и войти как Владелец'
                : 'Отправить анкету и подключиться'}
          </button>
        </form>
      </div>
    </div>
  );
}

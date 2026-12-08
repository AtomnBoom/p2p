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

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '0.65rem',
    borderRadius: '6px',
    border: '1px solid #cbd5e1',
    fontSize: '0.95rem',
    boxSizing: 'border-box',
  };

  return (
    <div style={{ maxWidth: '580px', margin: '2rem auto', fontFamily: 'system-ui, sans-serif' }}>
      <h2 style={{ marginBottom: '0.5rem' }}>Настройка децентрализованного узла</h2>
      <p style={{ color: '#475569', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
        Ваш криптографический ключ (Ed25519):{' '}
        <code style={{ background: '#f1f5f9', padding: '2px 6px', borderRadius: '4px' }}>
          {localPubKey.slice(0, 16)}...{localPubKey.slice(-8)}
        </code>
      </p>

      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem' }}>
        <button
          type="button"
          onClick={() => setMode('create')}
          style={{
            flex: 1,
            padding: '0.75rem',
            borderRadius: '8px',
            border: 'none',
            cursor: 'pointer',
            fontWeight: 600,
            background: mode === 'create' ? '#1e293b' : '#e2e8f0',
            color: mode === 'create' ? '#ffffff' : '#1e293b',
          }}
        >
          1. Создать сеть (Владелец)
        </button>
        <button
          type="button"
          onClick={() => setMode('join')}
          style={{
            flex: 1,
            padding: '0.75rem',
            borderRadius: '8px',
            border: 'none',
            cursor: 'pointer',
            fontWeight: 600,
            background: mode === 'join' ? '#1e293b' : '#e2e8f0',
            color: mode === 'join' ? '#ffffff' : '#1e293b',
          }}
        >
          2. Войти по коду сети
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          background: '#f8fafc',
          padding: '1.5rem',
          borderRadius: '12px',
          border: '1px solid #e2e8f0',
        }}
      >
        {mode === 'create' ? (
          <div>
            <label style={{ display: 'block', fontWeight: 600, marginBottom: '0.35rem' }}>
              Название образовательной сети *
            </label>
            <input
              type="text"
              value={networkName}
              onChange={(e) => setNetworkName(e.target.value)}
              style={inputStyle}
              required
            />
          </div>
        ) : (
          <div>
            <label style={{ display: 'block', fontWeight: 600, marginBottom: '0.35rem' }}>
              Код приглашения в сеть *
            </label>
            <textarea
              rows={3}
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="Вставьте код, полученный от владельца или администратора..."
              style={inputStyle}
              required
            />
          </div>
        )}

        <div>
          <label style={{ display: 'block', fontWeight: 600, marginBottom: '0.35rem' }}>
            ФИО *
          </label>
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Иванов Иван Иванович"
            style={inputStyle}
            required
          />
        </div>

        <div>
          <label style={{ display: 'block', fontWeight: 600, marginBottom: '0.35rem' }}>
            Группа / подразделение *
          </label>
          <input
            type="text"
            value={groupOrDepartment}
            onChange={(e) => setGroupOrDepartment(e.target.value)}
            placeholder="Учебная группа 302 / Кафедра №4"
            style={inputStyle}
            required
          />
        </div>

        <div>
          <label style={{ display: 'block', fontWeight: 600, marginBottom: '0.35rem' }}>
            Звание / должность *
          </label>
          <input
            type="text"
            value={rankOrPosition}
            onChange={(e) => setRankOrPosition(e.target.value)}
            placeholder="Курсант / Преподаватель / Начальник курса"
            style={inputStyle}
            required
          />
        </div>

        <div>
          <label style={{ display: 'block', fontWeight: 600, marginBottom: '0.35rem' }}>
            Дополнительная информация
          </label>
          <input
            type="text"
            value={additionalInfo}
            onChange={(e) => setAdditionalInfo(e.target.value)}
            placeholder="Необязательно"
            style={inputStyle}
          />
        </div>

        {error && (
          <div style={{ padding: '0.75rem', background: '#fee2e2', color: '#991b1b', borderRadius: '6px' }}>
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          style={{
            padding: '0.85rem',
            borderRadius: '8px',
            border: 'none',
            background: '#2563eb',
            color: '#ffffff',
            fontWeight: 600,
            fontSize: '1rem',
            cursor: 'pointer',
            marginTop: '0.5rem',
          }}
        >
          {submitting
            ? 'Криптографическая инициализация...'
            : mode === 'create'
              ? 'Создать сеть и стать Владельцем'
              : 'Отправить анкету и войти'}
        </button>
      </form>
    </div>
  );
}

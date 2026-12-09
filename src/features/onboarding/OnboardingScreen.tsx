import React, { useState } from 'react';
import { NetworkSnapshot, SystemStatus } from '@shared/types/ipc';
import { UserProfileData } from '@shared/types/user';

interface OnboardingScreenProps {
  status: SystemStatus;
  onStatusChange: (newStatus: SystemStatus) => void;
  onNetworkReady: (snapshot: NetworkSnapshot) => void;
}

export function OnboardingScreen({
  status,
  onStatusChange,
  onNetworkReady,
}: OnboardingScreenProps): React.ReactElement {
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');

  const [fullName, setFullName] = useState('');
  const [groupOrDepartment, setGroupOrDepartment] = useState('');
  const [rankOrPosition, setRankOrPosition] = useState('');
  const [additionalInfo, setAdditionalInfo] = useState('');

  const [networkKey, setNetworkKey] = useState('');
  const [newNetworkName, setNewNetworkName] = useState('Кафедральный учебный комплекс');
  const [initOwnerMode, setInitOwnerMode] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAuthSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (authTab === 'login') {
        const nextStatus = await window.electronAPI.loginWithCredentials(login, password);
        onStatusChange(nextStatus);
        if (nextStatus.hasNetwork) {
          const snap = await window.electronAPI.getNetworkSnapshot();
          if (snap) onNetworkReady(snap);
        }
      } else {
        if (!fullName.trim() || !groupOrDepartment.trim() || !rankOrPosition.trim()) {
          throw new Error('Заполните обязательные поля: ФИО, Группа/подразделение и Звание/должность');
        }
        const profile: UserProfileData = {
          fullName: fullName.trim(),
          groupOrDepartment: groupOrDepartment.trim(),
          rankOrPosition: rankOrPosition.trim(),
          ...(additionalInfo.trim() ? { additionalInfo: additionalInfo.trim() } : {}),
        };
        const nextStatus = await window.electronAPI.registerAccount(login, password, profile);
        onStatusChange(nextStatus);
        if (nextStatus.hasNetwork) {
          const snap = await window.electronAPI.getNetworkSnapshot();
          if (snap) onNetworkReady(snap);
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ошибка авторизации');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConnectNetwork = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const snap = initOwnerMode
        ? await window.electronAPI.createInitialNetwork(newNetworkName)
        : await window.electronAPI.attachNetworkByKey(networkKey);
      onNetworkReady(snap);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ошибка подключения к сети');
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem 1rem', background: 'var(--bg-app)' }}>
      <div className="edu-card" style={{ width: '100%', maxWidth: '520px', padding: '2rem' }}>
        <div style={{ marginBottom: '1.25rem' }}>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>
            {status.isAuthenticated
              ? 'Подключение к образовательной сети'
              : authTab === 'login'
                ? 'Вход в учётную запись'
                : 'Создание учётной записи'}
          </h1>
        </div>

        {!status.isAuthenticated ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem', background: 'var(--bg-subtle)', padding: '0.3rem', borderRadius: '12px', marginBottom: '1.35rem', border: '1px solid var(--border-light)' }}>
              <button
                type="button"
                onClick={() => { setAuthTab('login'); setError(null); }}
                className={authTab === 'login' ? 'edu-btn edu-btn-primary' : 'edu-btn'}
                style={{ background: authTab === 'login' ? undefined : 'transparent', color: authTab === 'login' ? undefined : 'var(--text-secondary)' }}
              >
                Вход (Логин / Пароль)
              </button>
              <button
                type="button"
                onClick={() => { setAuthTab('register'); setError(null); }}
                className={authTab === 'register' ? 'edu-btn edu-btn-primary' : 'edu-btn'}
                style={{ background: authTab === 'register' ? undefined : 'transparent', color: authTab === 'register' ? undefined : 'var(--text-secondary)' }}
              >
                Создать учётную запись
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>Логин *</label>
                  <input type="text" value={login} onChange={(e) => setLogin(e.target.value)} placeholder="ivanov_ii" className="edu-input" required />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>Пароль *</label>
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="edu-input" required />
                </div>
              </div>

              {authTab === 'register' && (
                <>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>ФИО *</label>
                    <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Иванов Иван Иванович" className="edu-input" required />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>Группа / подразделение *</label>
                      <input type="text" value={groupOrDepartment} onChange={(e) => setGroupOrDepartment(e.target.value)} placeholder="Группа 302" className="edu-input" required />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>Звание / должность *</label>
                      <input type="text" value={rankOrPosition} onChange={(e) => setRankOrPosition(e.target.value)} placeholder="Курсант / Преподаватель" className="edu-input" required />
                    </div>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>Дополнительная информация</label>
                    <input type="text" value={additionalInfo} onChange={(e) => setAdditionalInfo(e.target.value)} placeholder="Необязательно" className="edu-input" />
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', background: 'var(--bg-subtle)', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
                    Внимание: ваш личный криптографический ключ шифруется паролем через PBKDF2-SHA512. Запомните пароль — восстановление без сервера невозможно.
                  </div>
                </>
              )}

              {error && <div style={{ padding: '0.7rem', background: 'rgba(220,38,38,0.14)', color: '#ef4444', borderRadius: '8px', fontSize: '0.85rem' }}>{error}</div>}

              <button type="submit" disabled={submitting} className="edu-btn edu-btn-primary" style={{ width: '100%', padding: '0.8rem', marginTop: '0.25rem' }}>
                {submitting ? 'Криптографическая проверка...' : authTab === 'login' ? 'Войти' : 'Зарегистрироваться и продолжить'}
              </button>
            </form>
          </>
        ) : (
          <form onSubmit={handleConnectNetwork} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {!initOwnerMode ? (
              <div>
                <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--text-secondary)' }}>
                  Ключ подключения к сети *
                </label>
                <textarea
                  rows={3}
                  value={networkKey}
                  onChange={(e) => setNetworkKey(e.target.value)}
                  placeholder="Вставьте ключ сети, полученный от владельца или администратора..."
                  className="edu-input"
                  required
                />
              </div>
            ) : (
              <div>
                <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--text-secondary)' }}>
                  Название новой сети (первичное развёртывание) *
                </label>
                <input type="text" value={newNetworkName} onChange={(e) => setNewNetworkName(e.target.value)} className="edu-input" required />
              </div>
            )}

            {error && <div style={{ padding: '0.7rem', background: 'rgba(220,38,38,0.14)', color: '#ef4444', borderRadius: '8px', fontSize: '0.85rem' }}>{error}</div>}

            <button type="submit" disabled={submitting} className="edu-btn edu-btn-primary" style={{ width: '100%', padding: '0.8rem' }}>
              {initOwnerMode ? 'Создать сеть как Владелец' : 'Подключиться к сети'}
            </button>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => void window.electronAPI.logoutAccount().then(onStatusChange)}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '0.8rem', cursor: 'pointer' }}
              >
                ← Выйти из аккаунта
              </button>
              {import.meta.env.DEV && (
                <button
                  type="button"
                  onClick={() => setInitOwnerMode(!initOwnerMode)}
                  style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', fontSize: '0.78rem', cursor: 'pointer' }}
                >
                  {initOwnerMode ? 'У меня есть ключ сети' : 'Развернуть первую сеть (Debug)'}
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

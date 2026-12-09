import React, { useEffect, useState } from 'react';
import { NetworkSnapshot, SystemStatus } from '@shared/types/ipc';
import { OnboardingScreen } from '@/features/onboarding/OnboardingScreen';
import { GovernancePanel } from '@/features/governance/GovernancePanel';
import { AuditLogPanel } from '@/features/audit/AuditLogPanel';
import { NetworkMonitorPanel } from '@/features/network/NetworkMonitorPanel';
import { MaterialsPanel } from '@/features/materials/MaterialsPanel';

type ThemeId =
  | 'modern'
  | 'light'
  | 'dark'
  | 'ocean'
  | 'nord'
  | 'dracula'
  | 'royal'
  | 'emerald'
  | 'sunset'
  | 'coffee'
  | 'gradient'
  | 'neon'
  | 'graphite';

const THEMES: { id: ThemeId; name: string }[] = [
  { id: 'modern', name: 'Современная (Nordic)' },
  { id: 'light', name: 'Светлая классика' },
  { id: 'dark', name: 'Тёмная графитовая' },
  { id: 'ocean', name: 'Глубокий океан' },
  { id: 'nord', name: 'Северное сияние' },
  { id: 'dracula', name: 'Дракула' },
  { id: 'royal', name: 'Королевский индиго' },
  { id: 'emerald', name: 'Тактическая изумрудная' },
  { id: 'sunset', name: 'Сумеречный закат' },
  { id: 'coffee', name: 'Кофейный эспрессо' },
  { id: 'gradient', name: 'Градиентная' },
  { id: 'neon', name: 'Неон' },
  { id: 'graphite', name: 'Строгий монохром' },
];

const ROLE_LABELS: Record<string, string> = {
  OWNER: 'Владелец сети',
  ADMIN: 'Администратор',
  TEACHER: 'Преподаватель',
  STUDENT: 'Курсант / Студент',
  PENDING: 'Ожидает проверки',
};

const TAB_TITLES: Record<'materials' | 'governance' | 'network' | 'audit', { title: string; subtitle: string }> = {
  materials: {
    title: 'Библиотека учебных пособий',
    subtitle: 'Электронные книги, методические материалы и тесты для самопроверки',
  },
  governance: {
    title: 'Участники и дисциплины',
    subtitle: 'Управление ролями, проверка анкет и закрепление преподавателей',
  },
  network: {
    title: 'Децентрализованная P2P-сеть',
    subtitle: 'Активные узлы, эстафетная синхронизация и прямое подключение по IP',
  },
  audit: {
    title: 'Журнал аудита и безопасности',
    subtitle: 'Криптографически подтверждённая история всех событий в сети',
  },
};

export function App(): React.ReactElement {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [snapshot, setSnapshot] = useState<NetworkSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<'materials' | 'governance' | 'network' | 'audit'>('materials');
  const [theme, setTheme] = useState<ThemeId>(() => {
    const saved = localStorage.getItem('edu-theme') as ThemeId | null;
    return saved && THEMES.some((t) => t.id === saved) ? saved : 'modern';
  });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('edu-theme', theme);
  }, [theme]);

  useEffect(() => {
    async function init(): Promise<void> {
      const sysStatus = await window.electronAPI.getSystemStatus();
      setStatus(sysStatus);
      if (sysStatus.isAuthenticated && sysStatus.hasNetwork) {
        const netSnapshot = await window.electronAPI.getNetworkSnapshot();
        setSnapshot(netSnapshot);
      }
    }
    void init();

    const timer = setInterval(() => {
      void window.electronAPI.getNetworkSnapshot().then((fresh) => {
        if (fresh) setSnapshot(fresh);
      });
    }, 2000);

    return () => clearInterval(timer);
  }, []);

  if (!status) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>
        Расшифровка защищённого контейнера...
      </div>
    );
  }

  if (!status.isAuthenticated || !snapshot) {
    return (
      <OnboardingScreen
        status={status}
        onStatusChange={setStatus}
        onNetworkReady={(newSnapshot) => setSnapshot(newSnapshot)}
      />
    );
  }
  const auditLogs = snapshot.auditLogs ?? [];
  const peersCount = snapshot.p2pStatus?.peers.length ?? 0;
  const safeSnapshot: NetworkSnapshot = {
    ...snapshot,
    subjects: snapshot.subjects ?? [],
    materials: snapshot.materials ?? [],
    proposals: snapshot.proposals ?? [],
    tests: snapshot.tests ?? [],
    testProposals: snapshot.testProposals ?? [],
    testResults: snapshot.testResults ?? {},
    auditLogs,
  };

  const handleCopyInvite = (): void => {
    void navigator.clipboard.writeText(safeSnapshot.inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleLogout = async (): Promise<void> => {
    const nextStatus = await window.electronAPI.logoutAccount();
    setStatus(nextStatus);
    setSnapshot(null);
  };

  const isAccountVerified = Boolean(safeSnapshot.localUser?.isVerified) && safeSnapshot.localRole !== 'PENDING';

  if (!isAccountVerified) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem 1rem', background: 'var(--bg-app)' }}>
        <div className="edu-card" style={{ maxWidth: '520px', width: '100%', padding: '2.25rem', textAlign: 'center' }}>
          <div style={{ width: '54px', height: '54px', borderRadius: '50%', background: 'var(--accent-soft)', color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem auto', fontSize: '1.4rem', fontWeight: 800 }}>
            ⏳
          </div>
          <h2 style={{ margin: '0 0 0.5rem 0' }}>Ожидание подтверждения учётной записи</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', lineHeight: 1.55, margin: '0 0 1.25rem 0' }}>
            Ваша заявка в сеть <strong>«{safeSnapshot.networkName}»</strong> отправлена. Доступ к учебным пособиям, тестам и списку участников откроется автоматически сразу после проверки анкеты Владельцем или Администратором.
          </p>
          <div style={{ background: 'var(--bg-subtle)', padding: '0.9rem', borderRadius: '10px', border: '1px solid var(--border-light)', fontSize: '0.84rem', textAlign: 'left', marginBottom: '1.25rem' }}>
            <div><strong>ФИО:</strong> {safeSnapshot.localUser?.profile.fullName}</div>
            <div><strong>Подразделение:</strong> {safeSnapshot.localUser?.profile.groupOrDepartment}</div>
            <div><strong>Должность/звание:</strong> {safeSnapshot.localUser?.profile.rankOrPosition}</div>
            <div style={{ marginTop: '0.4rem', color: 'var(--accent-primary)' }}>
              <strong>Статус P2P-связи:</strong> {peersCount > 0 ? `Подключено узлов: ${peersCount}` : 'Поиск активных узлов сети...'}
            </div>
          </div>
          <button type="button" onClick={() => void handleLogout()} className="edu-btn edu-btn-secondary" style={{ width: '100%' }}>
            Выйти из учётной записи
          </button>
        </div>
      </div>
    );
  }

  const headerMeta = TAB_TITLES[activeTab];

  return (
    <div style={{ minHeight: '100vh', display: 'flex' }}>
      {/* Левая боковая панель навигации */}
      <aside style={{ width: '270px', flexShrink: 0, background: 'var(--bg-sidebar)', borderRight: '1px solid var(--border-light)', backdropFilter: 'blur(14px)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '1.35rem 1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0 0.4rem', marginBottom: '1.5rem' }}>
            <div style={{ width: '40px', height: '40px', flexShrink: 0, borderRadius: '11px', background: 'var(--accent-primary)', color: 'var(--accent-contrast)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '0.95rem', boxShadow: 'var(--glow-effect)' }}>
              P2P
            </div>
            <div style={{ overflow: 'hidden', minWidth: 0, flex: 1 }}>
              <div className="edu-marquee-wrap" title={safeSnapshot.networkName} style={{ fontWeight: 700, fontSize: '0.98rem' }}>
                <span className="edu-marquee-text">{safeSnapshot.networkName}</span>
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: peersCount > 0 ? '#10b981' : '#94a3b8' }} />
                {peersCount > 0 ? `В сети: ${peersCount} узл.` : 'Автономный режим'}
              </div>
            </div>
          </div>

          <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <button type="button" onClick={() => setActiveTab('materials')} className={`edu-sidebar-btn ${activeTab === 'materials' ? 'active' : ''}`}>
              <span>Учебные пособия</span>
              <span style={{ fontSize: '0.78rem', opacity: 0.8 }}>{safeSnapshot.materials.length}</span>
            </button>
            <button type="button" onClick={() => setActiveTab('governance')} className={`edu-sidebar-btn ${activeTab === 'governance' ? 'active' : ''}`}>
              <span>Участники и предметы</span>
              <span style={{ fontSize: '0.78rem', opacity: 0.8 }}>{safeSnapshot.users.length}</span>
            </button>
            <button type="button" onClick={() => setActiveTab('network')} className={`edu-sidebar-btn ${activeTab === 'network' ? 'active' : ''}`}>
              <span>Сеть и узлы</span>
              <span style={{ fontSize: '0.78rem', opacity: 0.8 }}>{peersCount}</span>
            </button>
            {(safeSnapshot.localRole === 'OWNER' || safeSnapshot.localRole === 'ADMIN') && (
              <button type="button" onClick={() => setActiveTab('audit')} className={`edu-sidebar-btn ${activeTab === 'audit' ? 'active' : ''}`}>
                <span>Журнал аудита</span>
                <span style={{ fontSize: '0.78rem', opacity: 0.8 }}>{auditLogs.length}</span>
              </button>
            )}
          </nav>
        </div>

        {/* Нижняя карточка профиля и приглашения */}
        <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-light)', borderRadius: '14px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div>
            <div style={{ fontSize: '0.88rem', fontWeight: 700 }}>{safeSnapshot.localUser?.profile.fullName}</div>
            <div style={{ fontSize: '0.76rem', color: 'var(--accent-primary)', fontWeight: 600, marginTop: '2px' }}>
              {ROLE_LABELS[safeSnapshot.localRole] ?? safeSnapshot.localRole}
            </div>
          </div>
          <button type="button" onClick={handleCopyInvite} className="edu-btn edu-btn-primary" style={{ width: '100%', fontSize: '0.8rem', padding: '0.5rem' }}>
            {copied ? 'Код скопирован!' : 'Код приглашения в сеть'}
          </button>
          <button type="button" onClick={() => void handleLogout()} className="edu-btn edu-btn-secondary" style={{ width: '100%', fontSize: '0.76rem', padding: '0.4rem' }}>
            Выйти из аккаунта (@{safeSnapshot.localUser?.login})
          </button>
        </div>
      </aside>

      {/* Правая основная рабочая зона */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <header style={{ padding: '1.25rem 2rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
              {headerMeta.title}
            </h1>
            <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              {headerMeta.subtitle}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 600 }}>Тема:</span>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as ThemeId)}
              className="edu-input"
              style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}
            >
              {THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        </header>

        <main style={{ flex: 1, padding: '1.5rem 2rem', maxWidth: '1200px', width: '100%' }}>
          {activeTab === 'materials' && <MaterialsPanel snapshot={safeSnapshot} onUpdate={setSnapshot} />}
          {activeTab === 'governance' && <GovernancePanel snapshot={safeSnapshot} onUpdate={setSnapshot} />}
          {activeTab === 'network' && <NetworkMonitorPanel snapshot={safeSnapshot} onUpdate={setSnapshot} />}
          {activeTab === 'audit' && <AuditLogPanel logs={auditLogs} />}
        </main>
      </div>
    </div>
  );
}

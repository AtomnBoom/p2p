import React, { useEffect, useState } from 'react';
import { NetworkSnapshot, SystemStatus } from '@shared/types/ipc';
import { OnboardingScreen } from '@/features/onboarding/OnboardingScreen';

export function App(): React.ReactElement {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [snapshot, setSnapshot] = useState<NetworkSnapshot | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    async function init(): Promise<void> {
      const sysStatus = await window.electronAPI.getSystemStatus();
      setStatus(sysStatus);
      if (sysStatus.isInitialized) {
        const netSnapshot = await window.electronAPI.getNetworkSnapshot();
        setSnapshot(netSnapshot);
      }
    }
    void init();
  }, []);

  if (!status) {
    return <p style={{ padding: '2rem', fontFamily: 'system-ui, sans-serif' }}>Загрузка криптоядра...</p>;
  }

  if (!snapshot) {
    return (
      <OnboardingScreen
        localPubKey={status.localPubKey}
        onComplete={(newSnapshot) => setSnapshot(newSnapshot)}
      />
    );
  }

  const handleCopyInvite = (): void => {
    void navigator.clipboard.writeText(snapshot.inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '2rem', maxWidth: '960px', margin: '0 auto' }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingBottom: '1rem',
          borderBottom: '1px solid #e2e8f0',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '1.4rem' }}>{snapshot.networkName}</h1>
          <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
            ID сети: {snapshot.networkId}
          </span>
        </div>
        <div style={{ textAlign: 'right' }}>
          <span
            style={{
              display: 'inline-block',
              padding: '0.35rem 0.75rem',
              borderRadius: '999px',
              background: '#dbeafe',
              color: '#1e40af',
              fontWeight: 700,
              fontSize: '0.85rem',
            }}
          >
            Роль: {snapshot.localRole}
          </span>
          <div style={{ fontSize: '0.85rem', color: '#475569', marginTop: '0.25rem' }}>
            {snapshot.localUser?.profile.fullName}
          </div>
        </div>
      </header>

      <section
        style={{
          background: '#f8fafc',
          padding: '1.25rem',
          borderRadius: '10px',
          border: '1px solid #e2e8f0',
          marginBottom: '1.5rem',
        }}
      >
        <h3 style={{ marginTop: 0 }}>Криптографический паспорт узла (Этап 1)</h3>
        <p style={{ margin: '0.5rem 0' }}>
          <strong>Владельцев в сети:</strong> {snapshot.ownersCount} из {snapshot.maxOwners} (лимит)
        </p>
        <p style={{ margin: '0.5rem 0' }}>
          <strong>Подписанных событий управления:</strong> {snapshot.events.length}
        </p>
        <div style={{ marginTop: '1rem' }}>
          <button
            type="button"
            onClick={handleCopyInvite}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            {copied ? 'Код приглашения скопирован!' : 'Скопировать код приглашения в сеть'}
          </button>
        </div>
      </section>
    </main>
  );
}

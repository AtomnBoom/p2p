import React, { useEffect, useState } from 'react';
import { NetworkSnapshot, SystemStatus } from '@shared/types/ipc';
import { OnboardingScreen } from '@/features/onboarding/OnboardingScreen';
import { GovernancePanel } from '@/features/governance/GovernancePanel';
import { AuditLogPanel } from '@/features/audit/AuditLogPanel';

export function App(): React.ReactElement {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [snapshot, setSnapshot] = useState<NetworkSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<'governance' | 'audit'>('governance');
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

  const auditLogs = snapshot.auditLogs ?? [];
  const safeSnapshot: NetworkSnapshot = {
    ...snapshot,
    subjects: snapshot.subjects ?? [],
    auditLogs,
  };

  const handleCopyInvite = (): void => {
    void navigator.clipboard.writeText(safeSnapshot.inviteCode);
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
          <h1 style={{ margin: 0, fontSize: '1.4rem' }}>{safeSnapshot.networkName}</h1>
          <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
            ID сети: {safeSnapshot.networkId}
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
            Роль: {safeSnapshot.localRole}
          </span>
          <div style={{ fontSize: '0.85rem', color: '#475569', marginTop: '0.25rem' }}>
            {safeSnapshot.localUser?.profile.fullName}
          </div>
        </div>
      </header>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={() => setActiveTab('governance')}
            style={{
              padding: '0.55rem 1rem',
              borderRadius: '8px',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 600,
              background: activeTab === 'governance' ? '#1e293b' : '#e2e8f0',
              color: activeTab === 'governance' ? '#fff' : '#1e293b',
            }}
          >
            Участники, роли и предметы
          </button>
          {(safeSnapshot.localRole === 'OWNER' || safeSnapshot.localRole === 'ADMIN') && (
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              style={{
                padding: '0.55rem 1rem',
                borderRadius: '8px',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 600,
                background: activeTab === 'audit' ? '#1e293b' : '#e2e8f0',
                color: activeTab === 'audit' ? '#fff' : '#1e293b',
              }}
            >
              Журнал аудита ({auditLogs.length})
            </button>
          )}
        </div>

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
          {copied ? 'Код скопирован!' : 'Код приглашения в сеть'}
        </button>
      </div>

      {activeTab === 'governance' ? (
        <GovernancePanel snapshot={safeSnapshot} onUpdate={setSnapshot} />
      ) : (
        <AuditLogPanel logs={auditLogs} />
      )}
    </main>
  );
}

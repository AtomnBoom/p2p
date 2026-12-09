import React, { useState } from 'react';
import { NetworkSnapshot } from '@shared/types/ipc';

interface NetworkMonitorPanelProps {
  snapshot: NetworkSnapshot;
  onUpdate: (newSnapshot: NetworkSnapshot) => void;
}

export function NetworkMonitorPanel({
  snapshot,
  onUpdate,
}: NetworkMonitorPanelProps): React.ReactElement {
  const [peerHost, setPeerHost] = useState('127.0.0.1');
  const [peerPort, setPeerPort] = useState('');
  const [newNetName, setNewNetName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const isOwner = snapshot.localRole === 'OWNER';
  const canViewAllNetworks = isOwner || snapshot.localRole === 'ADMIN';
  const allNetworks = snapshot.allNetworks ?? [];

  const p2p = snapshot.p2pStatus ?? {
    listenPort: 0,
    localAddresses: ['127.0.0.1'],
    publicEndpoint: null,
    peers: [],
    lastSyncAt: null,
  };

  const handleCreateNetwork = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!newNetName.trim() || !isOwner) return;
    setError(null);
    try {
      const updated = await window.electronAPI.createAdditionalNetwork(newNetName.trim());
      onUpdate(updated);
      setNewNetName('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ошибка создания сети');
    }
  };

  const handleSwitchNetwork = async (networkId: string): Promise<void> => {
    setError(null);
    try {
      const updated = await window.electronAPI.switchActiveNetwork(networkId);
      onUpdate(updated);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ошибка переключения сети');
    }
  };

  const handleConnect = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const portNum = Number(peerPort);
    if (!peerHost.trim() || !portNum) return;
    const updated = await window.electronAPI.connectToPeer(peerHost.trim(), portNum);
    onUpdate(updated);
    setPeerPort('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {error && (
        <div style={{ padding: '0.8rem', background: 'rgba(220,38,38,0.14)', color: '#ef4444', borderRadius: '10px' }}>
          {error}
        </div>
      )}

      {/* Реестр сетей (для Владельца и Администратора) */}
      {canViewAllNetworks && (
        <section className="edu-card" style={{ padding: '1.35rem' }}>
          <h3 style={{ marginTop: 0, marginBottom: '0.35rem' }}>
            Реестр образовательных сетей ({allNetworks.length})
          </h3>
          <p style={{ margin: '0 0 1rem 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            {isOwner
              ? 'Как Владелец, вы можете создавать новые изолированные сети и переключаться между ними.'
              : 'Как Администратор, вы можете просматривать состояние всех сетей (создание доступно только Владельцу).'}
          </p>

          {isOwner && (
            <form onSubmit={handleCreateNetwork} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
              <input
                type="text"
                placeholder="Название новой сети (напр. Поток 2026 — Спецкурс)"
                value={newNetName}
                onChange={(e) => setNewNetName(e.target.value)}
                className="edu-input"
                style={{ flex: 1 }}
                required
              />
              <button type="submit" className="edu-btn edu-btn-primary">
                + Создать новую сеть
              </button>
            </form>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            {allNetworks.map((net) => (
              <div
                key={net.networkId}
                style={{
                  background: 'var(--bg-subtle)',
                  padding: '0.85rem 1rem',
                  borderRadius: '10px',
                  border: net.isActive ? '1px solid var(--accent-primary)' : '1px solid var(--border-light)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '1rem',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <strong>{net.networkName}</strong>
                    {net.isActive && (
                      <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: 'var(--accent-soft)', color: 'var(--accent-primary)' }}>
                        Активна сейчас
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                    Участников: {net.usersCount} • Пособий: {net.materialsCount} • Ваша роль: {net.localRole}
                  </div>
                </div>

                {!net.isActive && (
                  <button
                    type="button"
                    onClick={() => void handleSwitchNetwork(net.networkId)}
                    className="edu-btn edu-btn-secondary"
                  >
                    Открыть сеть
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Статус текущего узла P2P */}
      <section className="edu-card" style={{ padding: '1.35rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <div>
            <h3 style={{ margin: 0 }}>Статус децентрализованного узла (AES-256-GCM P2P)</h3>
            <p style={{ margin: '0.4rem 0', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              TCP-порт: <strong>{p2p.listenPort}</strong> • Локальные IP:{' '}
              <code>{p2p.localAddresses.join(', ')}</code>
            </p>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              Последняя синхронизация:{' '}
              {p2p.lastSyncAt ? new Date(p2p.lastSyncAt).toLocaleTimeString('ru-RU') : 'Ожидание пиров'}
            </p>
            <div style={{ marginTop: '0.45rem', fontSize: '0.78rem', color: p2p.listenPort > 0 ? '#16a34a' : '#ef4444' }}>
              {p2p.listenPort > 0
                ? `● Сокет прослушивания активен (порт ${p2p.listenPort}). Если пиры в LAN не видны, разрешите приложение в Брандмауэре Windows.`
                : '● Ошибка открытия TCP-порта'}
            </div>
          </div>

          {import.meta.env.DEV && (
            <button
              type="button"
              onClick={() => void window.electronAPI.spawnSecondInstance()}
              className="edu-btn edu-btn-secondary"
              style={{ borderStyle: 'dashed' }}
            >
              + Запустить 2-е окно (Debug)
            </button>
          )}
        </div>
      </section>

      {/* Подключение к пиру */}
      <section className="edu-card" style={{ padding: '1.35rem' }}>
        <h3 style={{ marginTop: 0 }}>Прямое подключение к пиру по IP:Port</h3>
        <form onSubmit={handleConnect} style={{ display: 'flex', gap: '0.5rem' }}>
          <input
            type="text"
            placeholder="IP-адрес узла"
            value={peerHost}
            onChange={(e) => setPeerHost(e.target.value)}
            className="edu-input"
            style={{ flex: 2 }}
            required
          />
          <input
            type="number"
            placeholder="TCP-порт"
            value={peerPort}
            onChange={(e) => setPeerPort(e.target.value)}
            className="edu-input"
            style={{ flex: 1 }}
            required
          />
          <button type="submit" className="edu-btn edu-btn-primary">
            Подключиться
          </button>
        </form>
      </section>
    </div>
  );
}

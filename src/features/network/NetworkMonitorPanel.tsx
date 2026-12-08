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

  const p2p = snapshot.p2pStatus ?? {
    listenPort: 0,
    localAddresses: ['127.0.0.1'],
    peers: [],
    lastSyncAt: null,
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <section style={{ background: '#f8fafc', padding: '1.25rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0 }}>Статус децентрализованного узла (P2P Mesh)</h3>
            <p style={{ margin: '0.4rem 0', fontSize: '0.9rem', color: '#475569' }}>
              Ваш TCP-порт узла: <strong>{p2p.listenPort}</strong> • Локальные IP:{' '}
              <code>{p2p.localAddresses.join(', ')}</code>
            </p>
            <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
              Последняя P2P-синхронизация:{' '}
              {p2p.lastSyncAt ? new Date(p2p.lastSyncAt).toLocaleTimeString('ru-RU') : 'Ожидание пиров'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void window.electronAPI.spawnSecondInstance()}
            style={{
              padding: '0.6rem 1rem',
              borderRadius: '8px',
              border: 'none',
              background: '#0f172a',
              color: '#fff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            + Запустить 2-е окно (Новый узел)
          </button>
        </div>
      </section>

      <section style={{ background: '#f8fafc', padding: '1.25rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
        <h3 style={{ marginTop: 0 }}>Прямое подключение к пиру по IP:Port (через интернет)</h3>
        <form onSubmit={handleConnect} style={{ display: 'flex', gap: '0.5rem' }}>
          <input
            type="text"
            placeholder="IP-адрес (напр. 127.0.0.1 или внешний IP)"
            value={peerHost}
            onChange={(e) => setPeerHost(e.target.value)}
            style={{ flex: 2, padding: '0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
            required
          />
          <input
            type="number"
            placeholder="TCP-порт пира"
            value={peerPort}
            onChange={(e) => setPeerPort(e.target.value)}
            style={{ flex: 1, padding: '0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
            required
          />
          <button
            type="submit"
            style={{
              padding: '0.55rem 1.2rem',
              borderRadius: '6px',
              border: 'none',
              background: '#2563eb',
              color: '#fff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Подключиться
          </button>
        </form>
      </section>

      <section style={{ background: '#f8fafc', padding: '1.25rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
        <h3 style={{ marginTop: 0 }}>Активные соединения с узлами ({p2p.peers.length})</h3>
        {p2p.peers.length === 0 ? (
          <p style={{ color: '#64748b', margin: 0 }}>
            Другие узлы пока не обнаружены. Откройте второе окно программы и войдите по коду сети — они найдут друг друга автоматически.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {p2p.peers.map((peer) => (
              <div
                key={peer.pubKey}
                style={{
                  background: '#fff',
                  padding: '0.85rem 1rem',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <strong>Узел {peer.pubKey.slice(0, 12)}...</strong>
                  <div style={{ fontSize: '0.82rem', color: '#475569' }}>
                    Адрес: {peer.address}:{peer.port} • Направление: {peer.direction}
                  </div>
                </div>
                <span style={{ color: '#16a34a', fontWeight: 700, fontSize: '0.85rem' }}>● Синхронизирован</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

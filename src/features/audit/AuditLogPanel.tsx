import React from 'react';
import { AuditLogEntry } from '@shared/types/audit';

interface AuditLogPanelProps {
  logs: AuditLogEntry[];
}

export function AuditLogPanel({ logs }: AuditLogPanelProps): React.ReactElement {
  return (
    <section style={{ background: '#f8fafc', padding: '1.25rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
      <h3 style={{ marginTop: 0 }}>Журнал аудита и событий безопасности ({logs.length})</h3>
      {logs.length === 0 ? (
        <p style={{ color: '#64748b' }}>Записей в журнале пока нет.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {logs.map((entry) => (
            <div
              key={entry.id}
              style={{
                background: '#fff',
                padding: '0.75rem 1rem',
                borderRadius: '6px',
                border: '1px solid #e2e8f0',
                fontSize: '0.88rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b', fontSize: '0.78rem' }}>
                <strong>{entry.action}</strong>
                <span>{new Date(entry.timestamp).toLocaleString('ru-RU')}</span>
              </div>
              <div style={{ marginTop: '0.25rem', color: '#0f172a' }}>{entry.details}</div>
              <div style={{ marginTop: '0.2rem', fontSize: '0.75rem', color: '#94a3b8' }}>
                Инициатор: {entry.actorPubKey.slice(0, 14)}...
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

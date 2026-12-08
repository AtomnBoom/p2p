import React from 'react';
import { AuditLogEntry } from '@shared/types/audit';

interface AuditLogPanelProps {
  logs: AuditLogEntry[];
}

export function AuditLogPanel({ logs }: AuditLogPanelProps): React.ReactElement {
  return (
    <section className="edu-card" style={{ padding: '1.35rem' }}>
      <h3 style={{ marginTop: 0 }}>Журнал аудита и событий безопасности ({logs.length})</h3>
      {logs.length === 0 ? (
        <p style={{ color: 'var(--text-muted)' }}>Записей в журнале пока нет.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          {logs.map((entry) => (
            <div
              key={entry.id}
              style={{
                background: 'var(--bg-subtle)',
                padding: '0.8rem 1rem',
                borderRadius: '10px',
                border: '1px solid var(--border-light)',
                fontSize: '0.88rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--accent-primary)', fontSize: '0.78rem' }}>
                <strong>{entry.action}</strong>
                <span style={{ color: 'var(--text-muted)' }}>{new Date(entry.timestamp).toLocaleString('ru-RU')}</span>
              </div>
              <div style={{ marginTop: '0.25rem', color: 'var(--text-primary)' }}>{entry.details}</div>
              <div style={{ marginTop: '0.2rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Инициатор: {entry.actorPubKey.slice(0, 14)}...
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

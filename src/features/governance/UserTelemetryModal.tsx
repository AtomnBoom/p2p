import React, { useMemo, useState } from 'react';
import { LoginSessionRecord, UserAccount } from '@shared/types/user';

interface UserTelemetryModalProps {
  user: UserAccount;
  allUsers: UserAccount[];
  onClose: () => void;
}

interface AggregatedIp {
  ip: string;
  count: number;
  lastSeen: number;
  sessions: LoginSessionRecord[];
}

export function UserTelemetryModal({
  user,
  allUsers,
  onClose,
}: UserTelemetryModalProps): React.ReactElement {
  const [tab, setTab] = useState<'devices' | 'localIp' | 'publicIp'>('devices');
  const [selectedDevice, setSelectedDevice] = useState<(typeof devicesList)[number] | null>(null);
  const [selectedIpDetail, setSelectedIpDetail] = useState<AggregatedIp | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; ip: string; kind: 'local' | 'public' } | null>(null);
  const [sharedIpReport, setSharedIpReport] = useState<{
    ip: string;
    matches: { fullName: string; login: string; role: string; count: number }[];
  } | null>(null);

  const sessions = useMemo(() => {
    const raw = user.loginHistory ?? [];
    if (raw.length > 0) return [...raw].sort((a, b) => b.startedAt - a.startedAt);
    return (user.devices ?? []).map((d) => ({
      id: d.deviceId,
      deviceId: d.deviceId,
      hostname: d.hostname,
      platform: d.osEdition,
      cpuModel: d.cpuModel,
      totalRamGb: d.totalRamGb,
      localIp: d.localIp,
      publicIp: d.publicIp,
      startedAt: d.lastLoginAt,
      endedAt: null,
    }));
  }, [user]);

  const devicesList = user.devices ?? [];
  const currentDevice = devicesList.at(0) ?? null;
  const previousDevice = devicesList.at(1) ?? null;
  const olderDevices = devicesList.slice(2);

  const aggregateIps = (kind: 'local' | 'public'): AggregatedIp[] => {
    const map = new Map<string, AggregatedIp>();
    for (const s of sessions) {
      const ip = kind === 'local' ? s.localIp : s.publicIp;
      if (!ip) continue;
      const existing = map.get(ip);
      if (!existing) {
        map.set(ip, { ip, count: 1, lastSeen: s.startedAt, sessions: [s] });
      } else {
        existing.count += 1;
        existing.lastSeen = Math.max(existing.lastSeen, s.startedAt);
        existing.sessions.push(s);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.lastSeen - a.lastSeen);
  };

  const localIps = useMemo(() => aggregateIps('local'), [sessions]);
  const publicIps = useMemo(() => aggregateIps('public'), [sessions]);

  const openSharedUsers = (ip: string, kind: 'local' | 'public'): void => {
    const matches: { fullName: string; login: string; role: string; count: number }[] = [];
    for (const u of allUsers) {
      const uSessions = u.loginHistory ?? [];
      const count = uSessions.filter((s) => (kind === 'local' ? s.localIp === ip : s.publicIp === ip)).length;
      if (count > 0) {
        matches.push({ fullName: u.profile.fullName, login: u.login, role: u.role, count });
      }
    }
    setSharedIpReport({ ip, matches: matches.sort((a, b) => b.count - a.count) });
    setContextMenu(null);
  };

  const fmt = (ts: number): string => new Date(ts).toLocaleString('ru-RU');
  const renderIpList = (items: AggregatedIp[], kind: 'local' | 'public'): React.ReactElement => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
        Нажмите ЛКМ по адресу для просмотра точного времени сессий, или ПКМ для поиска общих пользователей.
      </div>
      {items.length === 0 ? (
        <p style={{ color: 'var(--text-muted)' }}>Записей пока нет.</p>
      ) : (
        items.map((item) => (
          <div
            key={item.ip}
            onClick={() => setSelectedIpDetail(item)}
            onContextMenu={(e) => {
              e.preventDefault();
              setContextMenu({ x: e.clientX, y: e.clientY, ip: item.ip, kind });
            }}
            style={{
              background: 'var(--bg-subtle)',
              padding: '0.75rem 1rem',
              borderRadius: '10px',
              border: '1px solid var(--border-light)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              cursor: 'pointer',
            }}
          >
            <div>
              <code style={{ fontSize: '0.95rem', fontWeight: 700 }}>{item.ip}</code>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                Последний вход: {fmt(item.lastSeen)}
              </div>
            </div>
            <span style={{ padding: '3px 10px', borderRadius: '999px', background: 'var(--accent-soft)', color: 'var(--accent-primary)', fontWeight: 700, fontSize: '0.8rem' }}>
              Входов: {item.count}
            </span>
          </div>
        ))
      )}
    </div>
  );

  return (
    <div onClick={() => setContextMenu(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 55, padding: '1rem' }}>
      <div className="edu-card" style={{ width: '100%', maxWidth: '720px', maxHeight: '88vh', overflowY: 'auto', padding: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <div>
            <h3 style={{ margin: 0 }}>{user.profile.fullName} (@{user.login})</h3>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Журнал устройств и сетевых подключений учётной записи
            </div>
          </div>
          <button type="button" onClick={onClose} className="edu-btn edu-btn-secondary">Закрыть</button>
        </div>

        <div style={{ display: 'flex', gap: '0.4rem', marginBottom: '1.15rem' }}>
          <button type="button" onClick={() => { setTab('devices'); setSelectedIpDetail(null); setSelectedDevice(null); }} className={tab === 'devices' ? 'edu-btn edu-btn-primary' : 'edu-btn edu-btn-secondary'}>
            Устройства ({devicesList.length})
          </button>
          <button type="button" onClick={() => { setTab('localIp'); setSelectedIpDetail(null); setSelectedDevice(null); }} className={tab === 'localIp' ? 'edu-btn edu-btn-primary' : 'edu-btn edu-btn-secondary'}>
            Локальные IP ({localIps.length})
          </button>
          <button type="button" onClick={() => { setTab('publicIp'); setSelectedIpDetail(null); setSelectedDevice(null); }} className={tab === 'publicIp' ? 'edu-btn edu-btn-primary' : 'edu-btn edu-btn-secondary'}>
            Внешние IP ({publicIps.length})
          </button>
        </div>

        {tab === 'devices' && selectedDevice && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <button type="button" onClick={() => setSelectedDevice(null)} className="edu-btn edu-btn-secondary" style={{ alignSelf: 'flex-start' }}>
              ← Назад к списку устройств
            </button>

            <div style={{ background: 'var(--bg-subtle)', padding: '1.15rem', borderRadius: '12px', border: '1px solid var(--accent-primary)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.84rem' }}>
              <div><span style={{ color: 'var(--text-muted)' }}>Имя устройства и пользователь ОС:</span><br /><strong>{selectedDevice.hostname}</strong> ({selectedDevice.osUser ?? 'User'})</div>
              <div><span style={{ color: 'var(--text-muted)' }}>Код устройства (HWID UUID):</span><br /><code style={{ fontSize: '0.78rem' }}>{selectedDevice.hwidUuid || selectedDevice.deviceId}</code></div>
              <div><span style={{ color: 'var(--text-muted)' }}>Платформа / Модель ПК:</span><br /><strong>{selectedDevice.motherboard ?? 'Стандартная'}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>Серийный номер BIOS / Код продукта:</span><br /><code>{selectedDevice.biosSerial ?? 'Н/Д'}</code> • <code style={{ fontSize: '0.76rem' }}>{selectedDevice.productId ?? 'Н/Д'}</code></div>
              <div><span style={{ color: 'var(--text-muted)' }}>Выпуск и версия Windows:</span><br /><strong>{selectedDevice.osEdition ?? 'Windows'}</strong> {selectedDevice.osDisplayVersion ? `(${selectedDevice.osDisplayVersion})` : ''}</div>
              <div><span style={{ color: 'var(--text-muted)' }}>Сборка ОС и дата установки:</span><br /><strong>{selectedDevice.osBuild ?? 'Н/Д'}</strong> ({selectedDevice.arch}) • Уст.: {selectedDevice.osInstallDate ?? 'Н/Д'}</div>
              <div><span style={{ color: 'var(--text-muted)' }}>Процессор (CPU):</span><br /><strong>{selectedDevice.cpuModel}</strong> ({selectedDevice.cpuCores ?? 0} пот., {(selectedDevice.cpuSpeedMhz / 1000).toFixed(2)} ГГц)</div>
              <div><span style={{ color: 'var(--text-muted)' }}>Видеоадаптер (GPU):</span><br /><strong>{selectedDevice.gpuModel ?? 'Не определён'}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>Оперативная память (RAM):</span><br /><strong>{selectedDevice.totalRamGb} ГБ</strong> (доступно {selectedDevice.freeRamGb ?? 0} ГБ)</div>
              <div><span style={{ color: 'var(--text-muted)' }}>Логические диски:</span><br /><strong>{selectedDevice.disksInfo ?? 'Н/Д'}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>MAC-адрес адаптера:</span><br /><code>{selectedDevice.macAddress ?? 'Не определён'}</code></div>
              <div><span style={{ color: 'var(--text-muted)' }}>Часовой пояс и аптайм:</span><br /><strong>{selectedDevice.timezone ?? 'UTC'}</strong> • Работает {selectedDevice.uptimeHours ?? 0} ч.</div>
              <div><span style={{ color: 'var(--text-muted)' }}>Последний локальный IP:</span><br /><code>{selectedDevice.localIp}</code></div>
              <div><span style={{ color: 'var(--text-muted)' }}>Последний внешний IP:</span><br /><code>{selectedDevice.publicIp}</code></div>
            </div>

            <h4 style={{ margin: '0.3rem 0' }}>Все сессии с этого устройства</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {sessions
                .filter((s) => s.deviceId === selectedDevice.deviceId)
                .map((s) => (
                  <div key={s.id} style={{ background: 'var(--bg-subtle)', padding: '0.7rem 0.9rem', borderRadius: '8px', border: '1px solid var(--border-light)', fontSize: '0.83rem' }}>
                    <div><strong>Время:</strong> с {fmt(s.startedAt)} по {s.endedAt ? fmt(s.endedAt) : 'Активна сейчас'}</div>
                    <div style={{ color: 'var(--text-muted)', marginTop: '2px' }}>Локальный IP: {s.localIp} • Внешний IP: {s.publicIp}</div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {tab === 'devices' && !selectedDevice && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Нажмите на любую карточку устройства, чтобы открыть его полный технический паспорт и историю сессий.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div
                onClick={() => currentDevice && setSelectedDevice(currentDevice)}
                style={{ background: 'var(--bg-subtle)', padding: '1rem', borderRadius: '12px', border: '1px solid var(--accent-primary)', cursor: currentDevice ? 'pointer' : 'default' }}
              >
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--accent-primary)', marginBottom: '0.4rem' }}>ТЕКУЩЕЕ УСТРОЙСТВО</div>
                {currentDevice ? (
                  <div style={{ fontSize: '0.82rem', lineHeight: 1.55 }}>
                    <div><strong>{currentDevice.hostname}</strong></div>
                    <div><strong>ОС:</strong> {currentDevice.osEdition} {currentDevice.osDisplayVersion ? `(${currentDevice.osDisplayVersion})` : ''}</div>
                    <div><strong>CPU:</strong> {currentDevice.cpuModel}</div>
                    <div><strong>GPU:</strong> {currentDevice.gpuModel ?? 'Не определён'}</div>
                    <div><strong>ОЗУ:</strong> {currentDevice.totalRamGb} ГБ</div>
                    <div><strong>HWID:</strong> <code style={{ fontSize: '0.74rem' }}>{currentDevice.hwidUuid || currentDevice.deviceId}</code></div>
                  </div>
                ) : <div style={{ color: 'var(--text-muted)' }}>Нет данных</div>}
              </div>

              <div
                onClick={() => previousDevice && setSelectedDevice(previousDevice)}
                style={{ background: 'var(--bg-subtle)', padding: '1rem', borderRadius: '12px', border: '1px solid var(--border-light)', cursor: previousDevice ? 'pointer' : 'default' }}
              >
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>ПРЕДЫДУЩЕЕ УСТРОЙСТВО</div>
                {previousDevice ? (
                  <div style={{ fontSize: '0.82rem', lineHeight: 1.55 }}>
                    <div><strong>{previousDevice.hostname}</strong></div>
                    <div><strong>ОС:</strong> {previousDevice.osEdition} {previousDevice.osDisplayVersion ? `(${previousDevice.osDisplayVersion})` : ''}</div>
                    <div><strong>CPU:</strong> {previousDevice.cpuModel}</div>
                    <div><strong>GPU:</strong> {previousDevice.gpuModel ?? 'Не определён'}</div>
                    <div><strong>ОЗУ:</strong> {previousDevice.totalRamGb} ГБ</div>
                    <div><strong>HWID:</strong> <code style={{ fontSize: '0.74rem' }}>{previousDevice.hwidUuid || previousDevice.deviceId}</code></div>
                  </div>
                ) : <div style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>Смены устройства ещё не было</div>}
              </div>
            </div>

            {olderDevices.length > 0 && (
              <div>
                <h4 style={{ margin: '0.4rem 0' }}>История остальных устройств ({olderDevices.length})</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  {olderDevices.map((d) => (
                    <div
                      key={d.deviceId}
                      onClick={() => setSelectedDevice(d)}
                      style={{ background: 'var(--bg-subtle)', padding: '0.65rem 0.9rem', borderRadius: '8px', border: '1px solid var(--border-light)', fontSize: '0.82rem', cursor: 'pointer' }}
                    >
                      <strong>{d.hostname}</strong> • {d.osEdition} • {d.cpuModel} • {d.totalRamGb} ГБ ОЗУ • Вход: {fmt(d.lastLoginAt)}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'localIp' && !selectedIpDetail && renderIpList(localIps, 'local')}
        {tab === 'publicIp' && !selectedIpDetail && renderIpList(publicIps, 'public')}

        {selectedIpDetail && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <button type="button" onClick={() => setSelectedIpDetail(null)} className="edu-btn edu-btn-secondary" style={{ alignSelf: 'flex-start' }}>
              ← Назад к списку IP
            </button>
            <h4 style={{ margin: '0.2rem 0' }}>Сессии входа с адреса {selectedIpDetail.ip} ({selectedIpDetail.count})</h4>
            {selectedIpDetail.sessions.map((s) => (
              <div key={s.id} style={{ background: 'var(--bg-subtle)', padding: '0.7rem 0.95rem', borderRadius: '8px', border: '1px solid var(--border-light)', fontSize: '0.84rem' }}>
                <div><strong>Устройство:</strong> {s.hostname} ({s.platform})</div>
                <div><strong>Сессия:</strong> с {fmt(s.startedAt)} по {s.endedAt ? fmt(s.endedAt) : 'Активна сейчас'}</div>
              </div>
            ))}
          </div>
        )}

        {sharedIpReport && (
          <div style={{ marginTop: '1rem', padding: '1rem', background: 'var(--bg-subtle)', borderRadius: '10px', border: '1px solid var(--accent-primary)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <strong>Общие пользователи с IP {sharedIpReport.ip}:</strong>
              <button type="button" onClick={() => setSharedIpReport(null)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>✕</button>
            </div>
            {sharedIpReport.matches.map((m) => (
              <div key={m.login} style={{ fontSize: '0.84rem', padding: '0.25rem 0' }}>
                • <strong>{m.fullName}</strong> (@{m.login}, {m.role}) — входов: <strong>{m.count}</strong>
              </div>
            ))}
          </div>
        )}
      </div>

      {contextMenu && (
        <div
          style={{ position: 'fixed', top: contextMenu.y, left: contextMenu.x, zIndex: 70, background: 'var(--bg-surface)', border: '1px solid var(--border-medium)', borderRadius: '8px', boxShadow: '0 8px 20px rgba(0,0,0,0.35)', padding: '0.3rem' }}
        >
          <button
            type="button"
            onClick={() => openSharedUsers(contextMenu.ip, contextMenu.kind)}
            className="edu-btn edu-btn-primary"
            style={{ fontSize: '0.82rem', padding: '0.45rem 0.85rem' }}
          >
            Общие пользователи
          </button>
        </div>
      )}
    </div>
  );
}

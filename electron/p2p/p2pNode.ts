import net from 'net';
import dgram from 'dgram';
import os from 'os';
import { PeerInfo, P2PStatus } from '../../shared/types/ipc';
import { LocalStateStore } from '../storage/localStateStore';

const DISCOVERY_PORT = 41234;
const MULTICAST_ADDR = '239.255.42.99';

interface WireMessage {
  type: 'HELLO' | 'SYNC_STATE' | 'PEER_LIST';
  networkId: string;
  senderPubKey: string;
  listenPort: number;
  payload?: unknown;
}

export class P2PNode {
  private readonly store: LocalStateStore;
  private readonly onStateUpdated: () => void;
  private tcpServer: net.Server | null = null;
  private udpSocket: dgram.Socket | null = null;
  private listenPort = 0;
  private lastSyncAt: number | null = null;
  private readonly connections = new Map<string, { socket: net.Socket; info: PeerInfo }>();
  private broadcastTimer: NodeJS.Timeout | null = null;

  constructor(store: LocalStateStore, onStateUpdated: () => void) {
    this.store = store;
    this.onStateUpdated = onStateUpdated;
  }

  public start(): void {
    if (this.tcpServer) return;

    this.tcpServer = net.createServer((socket) => {
      this.setupSocket(socket, 'INBOUND');
    });

    this.tcpServer.listen(0, '0.0.0.0', () => {
      const addr = this.tcpServer?.address();
      if (addr && typeof addr === 'object') {
        this.listenPort = addr.port;
        this.startUdpDiscovery();
      }
    });
  }

  private getLocalIPv4Addresses(): string[] {
    const interfaces = os.networkInterfaces();
    const result: string[] = [];
    for (const ifaceList of Object.values(interfaces)) {
      if (!ifaceList) continue;
      for (const iface of ifaceList) {
        if (iface.family === 'IPv4' && !iface.internal) {
          result.push(iface.address);
        }
      }
    }
    return result.length > 0 ? result : ['127.0.0.1'];
  }

  private startUdpDiscovery(): void {
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.udpSocket = socket;

    socket.on('error', () => {
      // Игнорируем сетевые ошибки UDP при отсутствии сети
    });

    socket.on('message', (msg, rinfo) => {
      try {
        const parsed = JSON.parse(msg.toString('utf-8')) as {
          magic: string;
          networkId: string;
          pubKey: string;
          tcpPort: number;
        };
        if (parsed.magic !== 'P2P_EDU_BEACON') return;
        if (parsed.pubKey === this.store.getLocalPubKey()) return;

        const localPayload = this.store.exportSyncPayload();
        if (!localPayload || localPayload.networkId !== parsed.networkId) return;

        if (!this.connections.has(parsed.pubKey) && this.store.getLocalPubKey() < parsed.pubKey) {
          this.connectToPeer(rinfo.address, parsed.tcpPort);
        }
      } catch {
        // Некорректный пакет
      }
    });

    socket.bind(DISCOVERY_PORT, () => {
      try {
        socket.addMembership(MULTICAST_ADDR);
      } catch {
        // Если нет активного сетевого интерфейса, работаем локально
      }
      this.sendBeacon();
      this.broadcastTimer = setInterval(() => this.sendBeacon(), 3000);
    });
  }

  private sendBeacon(): void {
    const payload = this.store.exportSyncPayload();
    if (!payload || !this.udpSocket || !this.listenPort) return;

    const beacon = Buffer.from(
      JSON.stringify({
        magic: 'P2P_EDU_BEACON',
        networkId: payload.networkId,
        pubKey: this.store.getLocalPubKey(),
        tcpPort: this.listenPort,
      }),
      'utf-8'
    );

    this.udpSocket.send(beacon, 0, beacon.length, DISCOVERY_PORT, MULTICAST_ADDR);
    this.udpSocket.send(beacon, 0, beacon.length, DISCOVERY_PORT, '127.0.0.1');
  }
  public connectToPeer(host: string, port: number): void {
    if (!port || port === this.listenPort && (host === '127.0.0.1' || host === 'localhost')) {
      return;
    }
    const socket = net.createConnection({ host, port }, () => {
      this.setupSocket(socket, 'OUTBOUND');
    });
    socket.on('error', () => {
      // Пир недоступен
    });
  }

  private setupSocket(socket: net.Socket, direction: 'INBOUND' | 'OUTBOUND'): void {
    let buffer = '';
    let remotePubKey: string | null = null;

    const sendMsg = (msg: WireMessage): void => {
      if (!socket.destroyed) {
        socket.write(`${JSON.stringify(msg)}\n`);
      }
    };

    const localData = this.store.exportSyncPayload();
    if (localData) {
      sendMsg({
        type: 'HELLO',
        networkId: localData.networkId,
        senderPubKey: this.store.getLocalPubKey(),
        listenPort: this.listenPort,
      });
    }

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf-8');
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line) as WireMessage;
          const currentLocal = this.store.exportSyncPayload();
          if (!currentLocal || msg.networkId !== currentLocal.networkId) {
            socket.destroy();
            return;
          }

          if (msg.type === 'HELLO') {
            remotePubKey = msg.senderPubKey;
            const remoteAddr = socket.remoteAddress?.replace('::ffff:', '') ?? '127.0.0.1';
            this.connections.set(remotePubKey, {
              socket,
              info: {
                pubKey: remotePubKey,
                address: remoteAddr,
                port: msg.listenPort,
                connectedAt: Date.now(),
                lastSeenAt: Date.now(),
                direction,
              },
            });

            sendMsg({
              type: 'SYNC_STATE',
              networkId: currentLocal.networkId,
              senderPubKey: this.store.getLocalPubKey(),
              listenPort: this.listenPort,
              payload: currentLocal,
            });
            this.onStateUpdated();
          } else if (msg.type === 'SYNC_STATE' && msg.payload) {
            const existing = remotePubKey ? this.connections.get(remotePubKey) : undefined;
            if (existing) existing.info.lastSeenAt = Date.now();

            const hasChanges = this.store.mergeRemoteState(
              msg.payload as Parameters<LocalStateStore['mergeRemoteState']>[0]
            );
            this.lastSyncAt = Date.now();
            if (hasChanges) {
              this.broadcastState(remotePubKey ?? undefined);
              this.onStateUpdated();
            }
          }
        } catch {
          // Ошибка разбора сообщения
        }
      }
    });

    const cleanup = (): void => {
      if (remotePubKey) {
        this.connections.delete(remotePubKey);
        this.onStateUpdated();
      }
    };

    socket.on('close', cleanup);
    socket.on('error', cleanup);
  }

  public broadcastState(excludePubKey?: string): void {
    const payload = this.store.exportSyncPayload();
    if (!payload) return;

    const msg: WireMessage = {
      type: 'SYNC_STATE',
      networkId: payload.networkId,
      senderPubKey: this.store.getLocalPubKey(),
      listenPort: this.listenPort,
      payload,
    };
    const serialized = `${JSON.stringify(msg)}\n`;

    for (const [pubKey, conn] of this.connections.entries()) {
      if (pubKey !== excludePubKey && !conn.socket.destroyed) {
        conn.socket.write(serialized);
      }
    }
  }

  public getStatus(): P2PStatus {
    return {
      listenPort: this.listenPort,
      localAddresses: this.getLocalIPv4Addresses(),
      peers: Array.from(this.connections.values()).map((c) => c.info),
      lastSyncAt: this.lastSyncAt,
    };
  }

  public stop(): void {
    if (this.broadcastTimer) clearInterval(this.broadcastTimer);
    this.udpSocket?.close();
    for (const conn of this.connections.values()) {
      conn.socket.destroy();
    }
    this.connections.clear();
    this.tcpServer?.close();
  }
}

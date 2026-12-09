import net from 'net';
import dgram from 'dgram';
import os from 'os';
import crypto from 'crypto';
import { PeerInfo, P2PStatus } from '../../shared/types/ipc';
import { decryptPacket, encryptPacket } from '../crypto/keys';
import { LocalStateStore } from '../storage/localStateStore';

const DISCOVERY_PORT = 41234;
const MULTICAST_ADDR = '239.255.42.99';
const STUN_SERVERS = [
  { host: 'https://google.com', port: 19302 },
  { host: 'https://cloudflare.com', port: 3478 },
];

interface WireMessage {
  type: 'HELLO' | 'SYNC_STATE' | 'PEER_EXCHANGE' | 'REQUEST_BLOB' | 'BLOB_DATA';
  networkId: string;
  senderPubKey: string;
  listenPort: number;
  publicEndpoint?: string | null;
  payload?: unknown;
}

export class P2PNode {
  private readonly store: LocalStateStore;
  private readonly onStateUpdated: () => void;
  private tcpServer: net.Server | null = null;
  private udpSocket: dgram.Socket | null = null;
  private listenPort = 0;
  private publicEndpoint: string | null = null;
  private lastSyncAt: number | null = null;
  private readonly connections = new Map<string, { socket: net.Socket; info: PeerInfo }>();
  private readonly knownEndpoints = new Set<string>();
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
        this.discoverPublicEndpointViaStun();
        this.connectToBootstrapPeers();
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

  private discoverPublicEndpointViaStun(): void {
    const stunClient = dgram.createSocket('udp4');
    const txId = crypto.randomBytes(12);
    const packet = Buffer.alloc(20);
    packet.writeUInt16BE(0x0001, 0);
    packet.writeUInt16BE(0x0000, 2);
    packet.writeUInt32BE(0x2112a442, 4);
    txId.copy(packet, 8);

    stunClient.on('message', (msg) => {
      if (msg.length >= 32 && msg.readUInt16BE(0) === 0x0101) {
        const xorPort = msg.readUInt16BE(26) ^ 0x2112;
        const xorIp = msg.readUInt32BE(28) ^ 0x2112a442;
        const ip = [
          (xorIp >>> 24) & 0xff,
          (xorIp >>> 16) & 0xff,
          (xorIp >>> 8) & 0xff,
          xorIp & 0xff,
        ].join('.');
        this.publicEndpoint = `${ip}:${xorPort}`;
        this.knownEndpoints.add(`${ip}:${this.listenPort}`);
      }
      stunClient.close();
    });

    stunClient.on('error', () => stunClient.close());
    const target = STUN_SERVERS[0];
    if (target) {
      stunClient.send(packet, 0, packet.length, target.port, target.host);
    }
  }

  private connectToBootstrapPeers(): void {
    for (const ep of this.store.getBootstrapEndpoints()) {
      const [host, portStr] = ep.split(':');
      const port = Number(portStr);
      if (host && port) {
        this.connectToPeer(host, port);
      }
    }
  }
  private startUdpDiscovery(): void {
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.udpSocket = socket;
    socket.on('error', () => {});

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
      } catch {}
    });

    socket.bind(DISCOVERY_PORT, () => {
      try {
        socket.addMembership(MULTICAST_ADDR);
      } catch {}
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
    if (!port || (port === this.listenPort && (host === '127.0.0.1' || host === 'localhost'))) {
      return;
    }
    this.knownEndpoints.add(`${host}:${port}`);
    const socket = net.createConnection({ host, port }, () => {
      this.setupSocket(socket, 'OUTBOUND');
    });
    socket.on('error', () => {});
  }

  private encodeWireLine(msg: WireMessage): string {
    const raw = JSON.stringify(msg);
    const secret = this.store.getNetworkSecret();
    const body = secret ? encryptPacket(raw, secret) : raw;
    return `${body}\n`;
  }

  private decodeWireLine(line: string): WireMessage | null {
    const secret = this.store.getNetworkSecret();
    const raw = secret ? decryptPacket(line, secret) : line;
    if (!raw) return null;
    return JSON.parse(raw) as WireMessage;
  }

  private setupSocket(socket: net.Socket, direction: 'INBOUND' | 'OUTBOUND'): void {
    let buffer = '';
    let remotePubKey: string | null = null;

    const sendMsg = (msg: WireMessage): void => {
      if (!socket.destroyed) socket.write(this.encodeWireLine(msg));
    };

    const localData = this.store.exportSyncPayload();
    if (localData) {
      sendMsg({
        type: 'HELLO',
        networkId: localData.networkId,
        senderPubKey: this.store.getLocalPubKey(),
        listenPort: this.listenPort,
        publicEndpoint: this.publicEndpoint,
      });
    }

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf-8');
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = this.decodeWireLine(line);
          const currentLocal = this.store.exportSyncPayload();
          if (!msg || !currentLocal || msg.networkId !== currentLocal.networkId) {
            socket.destroy();
            return;
          }

          if (msg.type === 'HELLO') {
            remotePubKey = msg.senderPubKey;
            const remoteAddr = socket.remoteAddress?.replace('::ffff:', '') ?? '127.0.0.1';
            this.knownEndpoints.add(`${remoteAddr}:${msg.listenPort}`);
            if (msg.publicEndpoint) this.knownEndpoints.add(msg.publicEndpoint);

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
            sendMsg({
              type: 'PEER_EXCHANGE',
              networkId: currentLocal.networkId,
              senderPubKey: this.store.getLocalPubKey(),
              listenPort: this.listenPort,
              payload: Array.from(this.knownEndpoints),
            });
            this.onStateUpdated();
          } else if (msg.type === 'PEER_EXCHANGE' && Array.isArray(msg.payload)) {
            for (const ep of msg.payload as string[]) {
              if (!this.knownEndpoints.has(ep)) {
                const [h, p] = ep.split(':');
                if (h && Number(p)) this.connectToPeer(h, Number(p));
              }
            }
          } else if (msg.type === 'SYNC_STATE' && msg.payload) {
            const existing = remotePubKey ? this.connections.get(remotePubKey) : undefined;
            if (existing) existing.info.lastSeenAt = Date.now();

            const hasChanges = this.store.mergeRemoteState(
              msg.payload as Parameters<LocalStateStore['mergeRemoteState']>[0]
            );
            this.lastSyncAt = Date.now();

            // Запрашиваем только те PDF и картинки, которых ещё нет на этом узле
            for (const missing of this.store.getMissingAttachments()) {
              sendMsg({
                type: 'REQUEST_BLOB',
                networkId: currentLocal.networkId,
                senderPubKey: this.store.getLocalPubKey(),
                listenPort: this.listenPort,
                payload: { sha256Hash: missing.sha256Hash },
              });
            }

            if (hasChanges) {
              this.broadcastState(remotePubKey ?? undefined);
              this.onStateUpdated();
            }
          } else if (msg.type === 'REQUEST_BLOB' && msg.payload) {
            const { sha256Hash } = msg.payload as { sha256Hash: string };
            const meta = this.store.findAttachmentByHash(sha256Hash);
            if (meta) {
              const b64 = this.store.exportAttachmentBase64(meta);
              if (b64) {
                sendMsg({
                  type: 'BLOB_DATA',
                  networkId: currentLocal.networkId,
                  senderPubKey: this.store.getLocalPubKey(),
                  listenPort: this.listenPort,
                  payload: { meta, base64Data: b64 },
                });
              }
            }
          } else if (msg.type === 'BLOB_DATA' && msg.payload) {
            const { meta, base64Data } = msg.payload as {
              meta: Parameters<LocalStateStore['importAttachmentBase64']>[0];
              base64Data: string;
            };
            this.store.importAttachmentBase64(meta, base64Data);
            this.onStateUpdated();
          }
        } catch {}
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
    const serialized = this.encodeWireLine(msg);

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
      publicEndpoint: this.publicEndpoint,
      peers: Array.from(this.connections.values()).map((c) => c.info),
      lastSyncAt: this.lastSyncAt,
    };
  }

  public getShareableEndpoints(): string[] {
    const endpoints = this.getLocalIPv4Addresses().map((ip) => `${ip}:${this.listenPort}`);
    if (this.publicEndpoint) {
      const pubIp = this.publicEndpoint.split(':')[0];
      if (pubIp) endpoints.unshift(`${pubIp}:${this.listenPort}`);
    }
    return Array.from(new Set([...endpoints, ...this.knownEndpoints]));
  }

  public stop(): void {
    if (this.broadcastTimer) clearInterval(this.broadcastTimer);
    this.udpSocket?.close();
    for (const conn of this.connections.values()) conn.socket.destroy();
    this.connections.clear();
    this.tcpServer?.close();
  }
}

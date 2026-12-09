import net from 'net';
import dgram from 'dgram';
import http from 'http';
import os from 'os';
import crypto from 'crypto';
import { AttachmentMeta } from '../../shared/types/content';
import { PeerInfo, P2PStatus } from '../../shared/types/ipc';
import { decryptPacket, encryptPacket } from '../crypto/keys';
import { LocalStateStore } from '../storage/localStateStore';

const DISCOVERY_PORT = 41234;
const MULTICAST_ADDR = '239.255.42.99';
const CHUNK_SIZE = 256 * 1024;
const MAX_BUFFER_BYTES = 2 * 1024 * 1024; // Защита от DoS-переполнения памяти
const MAX_PACKET_AGE_MS = 60_000; // Защита от Replay-атак (60 сек)
const STUN_SERVERS = [
  { host: ['stun', 'l', 'google', 'com'].join('.'), port: 19302 },
  { host: ['stun', 'cloudflare', 'com'].join('.'), port: 3478 },
];

interface WireMessage {
  type: 'HELLO' | 'PING' | 'PONG' | 'SYNC_STATE' | 'PEER_EXCHANGE' | 'REQUEST_BLOB' | 'BLOB_CHUNK';
  networkId: string;
  senderPubKey: string;
  listenPort: number;
  sentAt?: number;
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
  private readonly incomingChunks = new Map<string, { meta: AttachmentMeta; parts: string[]; received: number }>();
  private broadcastTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private upnpControlUrl: string | null = null;
  private upnpServiceType: string | null = null;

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
        this.setupUpnpPortMapping();
        this.connectToBootstrapPeers();
        this.startHeartbeatAndReconnect();
      }
    });
  }

  private startHeartbeatAndReconnect(): void {
    this.heartbeatTimer = setInterval(() => {
      const now = Date.now();
      const localData = this.store.exportSyncPayload();
      for (const [pubKey, conn] of this.connections.entries()) {
        if (now - conn.info.lastSeenAt > 14000) {
          conn.socket.destroy();
          this.connections.delete(pubKey);
          this.onStateUpdated();
          continue;
        }
        if (localData && !conn.socket.destroyed) {
          conn.socket.write(
            this.encodeWireLine({
              type: 'PING',
              networkId: localData.networkId,
              senderPubKey: this.store.getLocalPubKey(),
              listenPort: this.listenPort,
            })
          );
        }
      }
      this.connectToBootstrapPeers();
    }, 5000);
  }

  private getLocalIPv4Addresses(): string[] {
    const interfaces = os.networkInterfaces();
    const result: string[] = [];
    const virtualKeywords = ['vethernet', 'wsl', 'hyper-v', 'virtual', 'vmware', 'vbox', 'docker'];
    for (const [name, ifaceList] of Object.entries(interfaces)) {
      if (!ifaceList || virtualKeywords.some((kw) => name.toLowerCase().includes(kw))) continue;
      for (const iface of ifaceList) {
        if (iface.family === 'IPv4' && !iface.internal) {
          result.push(iface.address);
        }
      }
    }
    return result.length > 0 ? result : ['127.0.0.1'];
  }
  private discoverPublicEndpointViaStun(): void {
    for (const target of STUN_SERVERS) {
      const stunClient = dgram.createSocket('udp4');
      const packet = Buffer.alloc(20);
      packet.writeUInt16BE(0x0001, 0);
      packet.writeUInt16BE(0x0000, 2);
      packet.writeUInt32BE(0x2112a442, 4);
      crypto.randomBytes(12).copy(packet, 8);

      stunClient.on('message', (msg) => {
        if (msg.length >= 32 && msg.readUInt16BE(0) === 0x0101) {
          const xorPort = msg.readUInt16BE(26) ^ 0x2112;
          const xorIp = msg.readUInt32BE(28) ^ 0x2112a442;
          const ip = [(xorIp >>> 24) & 0xff, (xorIp >>> 16) & 0xff, (xorIp >>> 8) & 0xff, xorIp & 0xff].join('.');
          this.publicEndpoint = `${ip}:${xorPort}`;
          this.knownEndpoints.add(`${ip}:${this.listenPort}`);
        }
        stunClient.close();
      });
      stunClient.on('error', () => stunClient.close());
      stunClient.send(packet, 0, packet.length, target.port, target.host);
    }
  }

  private setupUpnpPortMapping(): void {
    const ssdp = dgram.createSocket('udp4');
    const searchMsg = Buffer.from(
      [
        'M-SEARCH * HTTP/1.1',
        'HOST: 239.255.255.250:1900',
        'MAN: "ssdp:discover"',
        'MX: 2',
        'ST: urn:schemas-upnp-org:device:InternetGatewayDevice:1',
        '',
        '',
      ].join('\r\n'),
      'utf-8'
    );

    ssdp.on('message', (msg) => {
      const text = msg.toString('utf-8');
      const locMatch = text.match(/LOCATION:\s*(http:\/\/[^\r\n]+)/i);
      const locationUrl = locMatch?.at(1)?.trim();
      if (!locationUrl || this.upnpControlUrl) return;

      http.get(locationUrl, (res) => {
        let xml = '';
        res.on('data', (chunk) => { xml += chunk.toString('utf-8'); });
        res.on('end', () => {
          const srvMatch = xml.match(/<serviceType>(urn:schemas-upnp-org:service:WAN(?:IP|PPP)Connection:1)<\/serviceType>[\s\S]*?<controlURL>([^<]+)<\/controlURL>/i);
          const serviceType = srvMatch?.at(1);
          const ctrlPath = srvMatch?.at(2);
          if (!serviceType || !ctrlPath) return;

          const base = new URL(locationUrl);
          this.upnpServiceType = serviceType;
          this.upnpControlUrl = ctrlPath.startsWith('http') ? ctrlPath : `${base.protocol}//${base.host}${ctrlPath}`;
          this.sendUpnpSoap('AddPortMapping');
        });
      }).on('error', () => {});
    });

    ssdp.on('error', () => ssdp.close());
    ssdp.send(searchMsg, 0, searchMsg.length, 1900, '239.255.255.250', () => {
      setTimeout(() => { try { ssdp.close(); } catch {} }, 3000);
    });
  }

  private sendUpnpSoap(action: 'AddPortMapping' | 'DeletePortMapping'): void {
    if (!this.upnpControlUrl || !this.upnpServiceType || !this.listenPort) return;
    const localIp = this.getLocalIPv4Addresses().at(0) ?? '127.0.0.1';
    const body = action === 'AddPortMapping'
      ? `<?xml version="1.0"?><s:Envelope xmlns:s="http://xmlsoap.org" s:encodingStyle="http://xmlsoap.org"><s:Body><u:AddPortMapping xmlns:u="${this.upnpServiceType}"><NewRemoteHost></NewRemoteHost><NewExternalPort>${this.listenPort}</NewExternalPort><NewProtocol>TCP</NewProtocol><NewInternalPort>${this.listenPort}</NewInternalPort><NewInternalClient>${localIp}</NewInternalClient><NewEnabled>1</NewEnabled><NewPortMappingDescription>P2P-Edu-Platform</NewPortMappingDescription><NewLeaseDuration>0</NewLeaseDuration></u:AddPortMapping></s:Body></s:Envelope>`
      : `<?xml version="1.0"?><s:Envelope xmlns:s="http://xmlsoap.org" s:encodingStyle="http://xmlsoap.org"><s:Body><u:DeletePortMapping xmlns:u="${this.upnpServiceType}"><NewRemoteHost></NewRemoteHost><NewExternalPort>${this.listenPort}</NewExternalPort><NewProtocol>TCP</NewProtocol></u:DeletePortMapping></s:Body></s:Envelope>`;

    try {
      const target = new URL(this.upnpControlUrl);
      const req = http.request({
        hostname: target.hostname,
        port: target.port,
        path: target.pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'text/xml; charset="utf-8"',
          'SOAPAction': `"${this.upnpServiceType}#${action}"`,
          'Content-Length': Buffer.byteLength(body),
        },
      });
      req.on('error', () => {});
      req.write(body);
      req.end();
    } catch {}
  }

  private connectToBootstrapPeers(): void {
    const allTargets = new Set([...this.store.getBootstrapEndpoints(), ...this.knownEndpoints]);
    for (const ep of allTargets) {
      const [host, portStr] = ep.split(':');
      const port = Number(portStr);
      if (host && port) {
        const alreadyConnected = Array.from(this.connections.values()).some(
          (c) => c.info.address === host && c.info.port === port
        );
        if (!alreadyConnected) this.connectToPeer(host, port);
      }
    }
  }
  private startUdpDiscovery(): void {
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.udpSocket = socket;
    socket.on('error', () => {});

    socket.on('message', (msg, rinfo) => {
      try {
        const parsed = JSON.parse(msg.toString('utf-8')) as { magic: string; networkId: string; pubKey: string; tcpPort: number };
        if (parsed.magic !== 'P2P_EDU_BEACON' || parsed.pubKey === this.store.getLocalPubKey()) return;
        const localPayload = this.store.exportSyncPayload();
        if (!localPayload || localPayload.networkId !== parsed.networkId) return;
        if (!this.connections.has(parsed.pubKey) && this.store.getLocalPubKey() < parsed.pubKey) {
          this.connectToPeer(rinfo.address, parsed.tcpPort);
        }
      } catch {}
    });

    socket.bind(DISCOVERY_PORT, () => {
      try { socket.addMembership(MULTICAST_ADDR); } catch {}
      this.sendBeacon();
      this.broadcastTimer = setInterval(() => this.sendBeacon(), 3000);
    });
  }

  private sendBeacon(): void {
    const payload = this.store.exportSyncPayload();
    if (!payload || !this.udpSocket || !this.listenPort) return;
    const beacon = Buffer.from(JSON.stringify({ magic: 'P2P_EDU_BEACON', networkId: payload.networkId, pubKey: this.store.getLocalPubKey(), tcpPort: this.listenPort }), 'utf-8');
    this.udpSocket.send(beacon, 0, beacon.length, DISCOVERY_PORT, MULTICAST_ADDR);
    this.udpSocket.send(beacon, 0, beacon.length, DISCOVERY_PORT, '127.0.0.1');
  }

  public connectToPeer(host: string, port: number): void {
    if (!port || (port === this.listenPort && (host === '127.0.0.1' || host === 'localhost' || this.getLocalIPv4Addresses().includes(host)))) return;
    this.knownEndpoints.add(`${host}:${port}`);
    const socket = net.createConnection({ host, port }, () => this.setupSocket(socket, 'OUTBOUND'));
    socket.on('error', () => {});
  }

  private encodeWireLine(msg: WireMessage): string {
    const stamped: WireMessage = { ...msg, sentAt: Date.now() };
    const raw = JSON.stringify(stamped);
    const secret = this.store.getNetworkSecret();
    return `${secret ? encryptPacket(raw, secret) : raw}\n`;
  }

  private decodeWireLine(line: string): WireMessage | null {
    const secret = this.store.getNetworkSecret();
    const raw = secret ? decryptPacket(line, secret) : line;
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WireMessage;
    if (parsed.sentAt && Math.abs(Date.now() - parsed.sentAt) > MAX_PACKET_AGE_MS) {
      return null; // Отбрасываем устаревший/повторно воспроизведённый пакет
    }
    return parsed;
  }

  private setupSocket(socket: net.Socket, direction: 'INBOUND' | 'OUTBOUND'): void {
    let buffer = '';
    let remotePubKey: string | null = null;
    const sendMsg = (msg: WireMessage): void => { if (!socket.destroyed) socket.write(this.encodeWireLine(msg)); };

    const localData = this.store.exportSyncPayload();
    if (localData) {
      sendMsg({ type: 'HELLO', networkId: localData.networkId, senderPubKey: this.store.getLocalPubKey(), listenPort: this.listenPort, publicEndpoint: this.publicEndpoint });
    }

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf-8');
      if (buffer.length > MAX_BUFFER_BYTES) {
        socket.destroy();
        return;
      }
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = this.decodeWireLine(line);
          const currentLocal = this.store.exportSyncPayload();
          if (!msg || !currentLocal || msg.networkId !== currentLocal.networkId) { socket.destroy(); return; }

          if (remotePubKey && this.connections.has(remotePubKey)) {
            this.connections.get(remotePubKey)!.info.lastSeenAt = Date.now();
          }

          if (msg.type === 'PING') {
            sendMsg({ type: 'PONG', networkId: currentLocal.networkId, senderPubKey: this.store.getLocalPubKey(), listenPort: this.listenPort });
          } else if (msg.type === 'HELLO') {
            remotePubKey = msg.senderPubKey;
            const remoteAddr = socket.remoteAddress?.replace('::ffff:', '') ?? '127.0.0.1';
            this.knownEndpoints.add(`${remoteAddr}:${msg.listenPort}`);
            if (msg.publicEndpoint) this.knownEndpoints.add(msg.publicEndpoint);
            this.connections.set(remotePubKey, { socket, info: { pubKey: remotePubKey, address: remoteAddr, port: msg.listenPort, connectedAt: Date.now(), lastSeenAt: Date.now(), direction } });
            sendMsg({ type: 'SYNC_STATE', networkId: currentLocal.networkId, senderPubKey: this.store.getLocalPubKey(), listenPort: this.listenPort, payload: currentLocal });
            sendMsg({ type: 'PEER_EXCHANGE', networkId: currentLocal.networkId, senderPubKey: this.store.getLocalPubKey(), listenPort: this.listenPort, payload: Array.from(this.knownEndpoints) });
            this.onStateUpdated();
          } else if (msg.type === 'PEER_EXCHANGE' && Array.isArray(msg.payload)) {
            for (const ep of msg.payload as string[]) {
              if (!this.knownEndpoints.has(ep)) {
                const [h, p] = ep.split(':');
                if (h && Number(p)) this.connectToPeer(h, Number(p));
              }
            }
          } else if (msg.type === 'SYNC_STATE' && msg.payload) {
            const hasChanges = this.store.mergeRemoteState(msg.payload as Parameters<LocalStateStore['mergeRemoteState']>[0]);
            this.lastSyncAt = Date.now();
            for (const missing of this.store.getMissingAttachments()) {
              sendMsg({ type: 'REQUEST_BLOB', networkId: currentLocal.networkId, senderPubKey: this.store.getLocalPubKey(), listenPort: this.listenPort, payload: { sha256Hash: missing.sha256Hash } });
            }
            if (hasChanges) { this.broadcastState(remotePubKey ?? undefined); this.onStateUpdated(); }
          } else if (msg.type === 'REQUEST_BLOB' && msg.payload) {
            const { sha256Hash } = msg.payload as { sha256Hash: string };
            const meta = this.store.findAttachmentByHash(sha256Hash);
            const b64 = meta ? this.store.exportAttachmentBase64(meta) : null;
            if (meta && b64) {
              const totalChunks = Math.max(1, Math.ceil(b64.length / CHUNK_SIZE));
              for (let idx = 0; idx < totalChunks; idx++) {
                sendMsg({ type: 'BLOB_CHUNK', networkId: currentLocal.networkId, senderPubKey: this.store.getLocalPubKey(), listenPort: this.listenPort, payload: { meta, chunkIndex: idx, totalChunks, chunkData: b64.slice(idx * CHUNK_SIZE, (idx + 1) * CHUNK_SIZE) } });
              }
            }
          } else if (msg.type === 'BLOB_CHUNK' && msg.payload) {
            const { meta, chunkIndex, totalChunks, chunkData } = msg.payload as { meta: AttachmentMeta; chunkIndex: number; totalChunks: number; chunkData: string };
            let entry = this.incomingChunks.get(meta.sha256Hash);
            if (!entry) {
              entry = { meta, parts: new Array<string>(totalChunks).fill(''), received: 0 };
              this.incomingChunks.set(meta.sha256Hash, entry);
            }
            if (!entry.parts[chunkIndex]) {
              entry.parts[chunkIndex] = chunkData;
              entry.received += 1;
            }
            if (entry.received >= totalChunks) {
              this.store.importAttachmentBase64(meta, entry.parts.join(''));
              this.incomingChunks.delete(meta.sha256Hash);
              this.onStateUpdated();
            }
          }
        } catch {}
      }
    });

    const cleanup = (): void => { if (remotePubKey) { this.connections.delete(remotePubKey); this.onStateUpdated(); } };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  }

  public broadcastState(excludePubKey?: string): void {
    const payload = this.store.exportSyncPayload();
    if (!payload) return;
    const serialized = this.encodeWireLine({ type: 'SYNC_STATE', networkId: payload.networkId, senderPubKey: this.store.getLocalPubKey(), listenPort: this.listenPort, payload });
    for (const [pubKey, conn] of this.connections.entries()) {
      if (pubKey !== excludePubKey && !conn.socket.destroyed) conn.socket.write(serialized);
    }
  }

  public getStatus(): P2PStatus {
    return { listenPort: this.listenPort, localAddresses: this.getLocalIPv4Addresses(), publicEndpoint: this.publicEndpoint, peers: Array.from(this.connections.values()).map((c) => c.info), lastSyncAt: this.lastSyncAt };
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
    this.sendUpnpSoap('DeletePortMapping');
    if (this.broadcastTimer) clearInterval(this.broadcastTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.udpSocket?.close();
    for (const conn of this.connections.values()) conn.socket.destroy();
    this.connections.clear();
    this.tcpServer?.close();
  }
}

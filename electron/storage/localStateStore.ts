import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { GovernanceEvent } from '../../shared/types/governance';
import { UserAccount, UserProfileData } from '../../shared/types/user';
import { generateKeyPair, KeyPair, sha256Hex, signData } from '../crypto/keys';
import { computeGovernanceState, GovernanceState } from '../core/governanceEngine';

interface PersistedStorage {
  keyPair: KeyPair;
  networkId: string | null;
  networkName: string | null;
  users: UserAccount[];
  governanceEvents: GovernanceEvent[];
}

export class LocalStateStore {
  private readonly filePath: string;
  private data: PersistedStorage;

  constructor() {
    const userDataDir = app.getPath('userData');
    this.filePath = path.join(userDataDir, 'p2p-edu-state.json');
    this.data = this.loadFromDisk();
  }

  private loadFromDisk(): PersistedStorage {
    if (fs.existsSync(this.filePath)) {
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      return JSON.parse(raw) as PersistedStorage;
    }

    const initial: PersistedStorage = {
      keyPair: generateKeyPair(),
      networkId: null,
      networkName: null,
      users: [],
      governanceEvents: [],
    };
    this.saveToDisk(initial);
    return initial;
  }

  private saveToDisk(state: PersistedStorage): void {
    fs.writeFileSync(this.filePath, JSON.stringify(state, null, 2), 'utf-8');
  }

  public getLocalPubKey(): string {
    return this.data.keyPair.publicKeyHex;
  }

  public isNetworkInitialized(): boolean {
    return this.data.networkId !== null && this.data.networkName !== null;
  }

  public createNewNetwork(networkName: string, ownerProfile: UserProfileData): GovernanceState {
    const networkId = crypto.randomUUID();
    const pubKey = this.data.keyPair.publicKeyHex;
    const now = Date.now();

    const ownerAccount: UserAccount = {
      pubKey,
      role: 'OWNER',
      profile: ownerProfile,
      isVerified: true,
      verifiedByPubKey: pubKey,
      assignedSubjectIds: [],
      createdAt: now,
      updatedAt: now,
    };

    const unsignedGenesis = {
      id: crypto.randomUUID(),
      type: 'GENESIS_OWNER' as const,
      targetPubKey: pubKey,
      timestamp: now,
      prevGovernanceHash: sha256Hex(networkId),
    };

    const signature = signData(unsignedGenesis, this.data.keyPair.privateKeyHex);
    const genesisEvent: GovernanceEvent = {
      ...unsignedGenesis,
      signature,
    };

    this.data.networkId = networkId;
    this.data.networkName = networkName;
    this.data.users = [ownerAccount];
    this.data.governanceEvents = [genesisEvent];
    this.saveToDisk(this.data);

    return this.getGovernanceState();
  }

  public getGovernanceState(): GovernanceState {
    if (!this.data.networkId || !this.data.networkName) {
      throw new Error('Сеть ещё не инициализирована');
    }
    return computeGovernanceState(
      this.data.networkId,
      this.data.networkName,
      this.data.users,
      this.data.governanceEvents
    );
  }

  public getInviteCode(): string {
    if (!this.data.networkId || !this.data.networkName) {
      throw new Error('Сеть не создана');
    }
    const payload = JSON.stringify({
      networkId: this.data.networkId,
      networkName: this.data.networkName,
      genesisPubKey: this.data.keyPair.publicKeyHex,
    });
    return Buffer.from(payload, 'utf-8').toString('base64');
  }

  public joinNetworkByInvite(inviteCode: string, profile: UserProfileData): GovernanceState {
    const decoded = JSON.parse(Buffer.from(inviteCode.trim(), 'base64').toString('utf-8')) as {
      networkId: string;
      networkName: string;
      genesisPubKey: string;
    };

    const pubKey = this.data.keyPair.publicKeyHex;
    const now = Date.now();

    const studentAccount: UserAccount = {
      pubKey,
      role: 'PENDING',
      profile,
      isVerified: false,
      verifiedByPubKey: null,
      assignedSubjectIds: [],
      createdAt: now,
      updatedAt: now,
    };

    this.data.networkId = decoded.networkId;
    this.data.networkName = decoded.networkName;
    this.data.users = [studentAccount];
    this.data.governanceEvents = [];
    this.saveToDisk(this.data);

    return this.getGovernanceState();
  }
}

import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { AuditActionType, AuditLogEntry } from '../../shared/types/audit';
import { Subject } from '../../shared/types/content';
import { GovernanceEvent, MAX_OWNERS } from '../../shared/types/governance';
import { UserAccount, UserProfileData } from '../../shared/types/user';
import { generateKeyPair, KeyPair, sha256Hex, signData } from '../crypto/keys';
import { computeGovernanceState, GovernanceState } from '../core/governanceEngine';

interface PersistedStorage {
  keyPair: KeyPair;
  networkId: string | null;
  networkName: string | null;
  users: UserAccount[];
  subjects: Subject[];
  governanceEvents: GovernanceEvent[];
  auditLogs: AuditLogEntry[];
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
      const parsed = JSON.parse(raw) as Partial<PersistedStorage>;
      return {
        keyPair: parsed.keyPair ?? generateKeyPair(),
        networkId: parsed.networkId ?? null,
        networkName: parsed.networkName ?? null,
        users: parsed.users ?? [],
        subjects: parsed.subjects ?? [],
        governanceEvents: parsed.governanceEvents ?? [],
        auditLogs: parsed.auditLogs ?? [],
      };
    }

    const initial: PersistedStorage = {
      keyPair: generateKeyPair(),
      networkId: null,
      networkName: null,
      users: [],
      subjects: [],
      governanceEvents: [],
      auditLogs: [],
    };
    this.saveToDisk(initial);
    return initial;
  }

  private saveToDisk(state: PersistedStorage): void {
    fs.writeFileSync(this.filePath, JSON.stringify(state, null, 2), 'utf-8');
  }

  private appendAuditLog(action: AuditActionType, targetId: string, details: string): void {
    const entry: AuditLogEntry = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      actorPubKey: this.data.keyPair.publicKeyHex,
      action,
      targetId,
      details,
    };
    this.data.auditLogs.unshift(entry);
  }

  public getLocalPubKey(): string {
    return this.data.keyPair.publicKeyHex;
  }

  public isNetworkInitialized(): boolean {
    return this.data.networkId !== null && this.data.networkName !== null;
  }

  public getSubjects(): Subject[] {
    return this.data.subjects;
  }

  public getAuditLogs(): AuditLogEntry[] {
    return this.data.auditLogs;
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
    this.data.subjects = [];
    this.data.governanceEvents = [genesisEvent];
    this.data.auditLogs = [];
    this.appendAuditLog('NETWORK_CREATED', networkId, `Создана сеть «${networkName}»`);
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
    this.data.subjects = [];
    this.data.governanceEvents = [];
    this.data.auditLogs = [];
    this.appendAuditLog('USER_REGISTERED', pubKey, `Заявка на вступление от ${profile.fullName}`);
    this.saveToDisk(this.data);

    return this.getGovernanceState();
  }

  private assertCanManageUsers(): GovernanceState {
    const state = this.getGovernanceState();
    const myPubKey = this.getLocalPubKey();
    const isPrivileged = state.owners.includes(myPubKey) || state.admins.includes(myPubKey);
    if (!isPrivileged) {
      throw new Error('Недостаточно прав: требуется роль Владельца или Администратора');
    }
    return state;
  }

  private assertIsOwner(): GovernanceState {
    const state = this.getGovernanceState();
    const myPubKey = this.getLocalPubKey();
    if (!state.owners.includes(myPubKey)) {
      throw new Error('Недостаточно прав: операция доступна только Владельцу сети');
    }
    return state;
  }

  public verifyAndUpdateUser(targetPubKey: string, updatedProfile: UserProfileData): GovernanceState {
    this.assertCanManageUsers();
    const user = this.data.users.find((u) => u.pubKey === targetPubKey);
    if (!user) {
      throw new Error('Пользователь не найден');
    }

    user.profile = updatedProfile;
    user.isVerified = true;
    user.verifiedByPubKey = this.getLocalPubKey();
    user.updatedAt = Date.now();

    this.appendAuditLog(
      'USER_VERIFIED',
      targetPubKey,
      `Подтверждена и обновлена анкета: ${updatedProfile.fullName}`
    );
    this.saveToDisk(this.data);
    return this.getGovernanceState();
  }

  public setAdminStatus(targetUserPubKey: string, action: 'GRANT' | 'REVOKE'): GovernanceState {
    const state = this.assertIsOwner();
    const targetUser = state.users[targetUserPubKey];
    if (!targetUser || !targetUser.isVerified) {
      throw new Error('Пользователь должен быть сначала подтверждён');
    }

    const unsigned = {
      id: crypto.randomUUID(),
      type: 'SET_ADMIN_STATUS' as const,
      issuerPubKey: this.getLocalPubKey(),
      targetUserPubKey,
      action,
      timestamp: Date.now(),
      prevGovernanceHash: state.currentHash,
    };

    const signature = signData(unsigned, this.data.keyPair.privateKeyHex);
    this.data.governanceEvents.push({ ...unsigned, signature });

    this.appendAuditLog(
      'ROLE_CHANGED',
      targetUserPubKey,
      action === 'GRANT'
        ? `Назначен Администратор: ${targetUser.profile.fullName}`
        : `Сняты права Администратора: ${targetUser.profile.fullName}`
    );
    this.saveToDisk(this.data);
    return this.getGovernanceState();
  }

  public grantCoOwner(targetAdminPubKey: string): GovernanceState {
    const state = this.assertIsOwner();
    if (state.owners.length >= MAX_OWNERS) {
      throw new Error(`Достигнут предел владельцев (${MAX_OWNERS}). Доступна только передача прав.`);
    }
    if (!state.admins.includes(targetAdminPubKey)) {
      throw new Error('Совладельцем можно назначить только действующего Администратора');
    }

    const targetUser = state.users[targetAdminPubKey];
    const unsigned = {
      id: crypto.randomUUID(),
      type: 'GRANT_OWNER' as const,
      issuerPubKey: this.getLocalPubKey(),
      targetAdminPubKey,
      timestamp: Date.now(),
      prevGovernanceHash: state.currentHash,
    };

    const signature = signData(unsigned, this.data.keyPair.privateKeyHex);
    this.data.governanceEvents.push({ ...unsigned, signature });

    this.appendAuditLog(
      'ROLE_CHANGED',
      targetAdminPubKey,
      `Назначен равный совладелец: ${targetUser?.profile.fullName ?? targetAdminPubKey}`
    );
    this.saveToDisk(this.data);
    return this.getGovernanceState();
  }

  public transferOwnership(targetAdminPubKey: string): GovernanceState {
    const state = this.assertIsOwner();
    if (!state.admins.includes(targetAdminPubKey)) {
      throw new Error('Передать права владельца можно только действующему Администратору');
    }

    const targetUser = state.users[targetAdminPubKey];
    const unsigned = {
      id: crypto.randomUUID(),
      type: 'TRANSFER_OWNER' as const,
      issuerPubKey: this.getLocalPubKey(),
      targetAdminPubKey,
      timestamp: Date.now(),
      prevGovernanceHash: state.currentHash,
    };

    const signature = signData(unsigned, this.data.keyPair.privateKeyHex);
    this.data.governanceEvents.push({ ...unsigned, signature });

    this.appendAuditLog(
      'ROLE_CHANGED',
      targetAdminPubKey,
      `Переданы права владельца пользователю ${targetUser?.profile.fullName ?? targetAdminPubKey} (текущий владелец понижен до Админа)`
    );
    this.saveToDisk(this.data);
    return this.getGovernanceState();
  }

  public createSubject(title: string, description: string): GovernanceState {
    this.assertCanManageUsers();
    const subject: Subject = {
      id: crypto.randomUUID(),
      title: title.trim(),
      description: description.trim(),
      createdByPubKey: this.getLocalPubKey(),
      createdAt: Date.now(),
    };
    this.data.subjects.push(subject);
    this.appendAuditLog('MATERIAL_PUBLISHED', subject.id, `Создан учебный предмет «${subject.title}»`);
    this.saveToDisk(this.data);
    return this.getGovernanceState();
  }

  public assignTeacherSubject(
    targetUserPubKey: string,
    subjectId: string,
    action: 'ASSIGN' | 'REMOVE'
  ): GovernanceState {
    const state = this.assertCanManageUsers();
    const targetUser = state.users[targetUserPubKey];
    const subject = this.data.subjects.find((s) => s.id === subjectId);
    if (!targetUser || !subject) {
      throw new Error('Пользователь или предмет не найден');
    }

    const unsigned = {
      id: crypto.randomUUID(),
      type: 'ASSIGN_TEACHER_SUBJECT' as const,
      issuerPubKey: this.getLocalPubKey(),
      targetUserPubKey,
      subjectId,
      action,
      timestamp: Date.now(),
      prevGovernanceHash: state.currentHash,
    };

    const signature = signData(unsigned, this.data.keyPair.privateKeyHex);
    this.data.governanceEvents.push({ ...unsigned, signature });

    this.appendAuditLog(
      'ROLE_CHANGED',
      targetUserPubKey,
      action === 'ASSIGN'
        ? `Преподаватель ${targetUser.profile.fullName} закреплён за предметом «${subject.title}»`
        : `Преподаватель ${targetUser.profile.fullName} откреплён от предмета «${subject.title}»`
    );
    this.saveToDisk(this.data);
    return this.getGovernanceState();
  }

  public simulateIncomingUser(profile: UserProfileData): GovernanceState {
    const fakeKeys = generateKeyPair();
    const now = Date.now();
    const newUser: UserAccount = {
      pubKey: fakeKeys.publicKeyHex,
      role: 'PENDING',
      profile,
      isVerified: false,
      verifiedByPubKey: null,
      assignedSubjectIds: [],
      createdAt: now,
      updatedAt: now,
    };
    this.data.users.push(newUser);
    this.appendAuditLog(
      'USER_REGISTERED',
      fakeKeys.publicKeyHex,
      `Поступила заявка в сеть от ${profile.fullName}`
    );
    this.saveToDisk(this.data);
    return this.getGovernanceState();
  }
}

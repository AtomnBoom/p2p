import { app, safeStorage } from 'electron';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { AuditActionType, AuditLogEntry } from '../../shared/types/audit';
import {
  AttachmentMeta,
  MaterialProposal,
  MaterialTest,
  StudyMaterial,
  Subject,
  TestProposal,
  TestQuestion,
} from '../../shared/types/content';
import { GovernanceEvent, MAX_OWNERS, SystemRole } from '../../shared/types/governance';
import { DeviceTelemetry, LoginSessionRecord, UserAccount, UserProfileData } from '../../shared/types/user';
import {
  createPasswordCredentials,
  decryptPacket,
  encryptPacket,
  generateKeyPair,
  generateNetworkSecret,
  protectPrivateKeyWithPassword,
  sha256Hex,
  signData,
  unlockPrivateKeyWithPassword,
  verifySignature,
} from '../crypto/keys';
import { computeGovernanceState, GovernanceState } from '../core/governanceEngine';
import { execFile } from 'child_process';
import { collectLocalDeviceTelemetry, refreshHardwareAndIp } from '../core/deviceInfo';

export interface TestResultSummary {
  bestScore: number;
  total: number;
}

export interface SavedNetworkSlot {
  networkId: string;
  networkName: string;
  networkSecret: string | null;
  bootstrapEndpoints: string[];
  users: UserAccount[];
  subjects: Subject[];
  materials: StudyMaterial[];
  proposals: MaterialProposal[];
  tests: MaterialTest[];
  testProposals: TestProposal[];
  testResults: Record<string, TestResultSummary>;
  governanceEvents: GovernanceEvent[];
  auditLogs: AuditLogEntry[];
}

interface PersistedVault {
  networkId: string | null;
  networkName: string | null;
  networkSecret: string | null;
  bootstrapEndpoints: string[];
  rememberedSession: ActiveSession | null;
  users: UserAccount[];
  subjects: Subject[];
  materials: StudyMaterial[];
  proposals: MaterialProposal[];
  tests: MaterialTest[];
  testProposals: TestProposal[];
  testResults: Record<string, TestResultSummary>;
  deletedIds: string[];
  governanceEvents: GovernanceEvent[];
  auditLogs: AuditLogEntry[];
  extraNetworks: SavedNetworkSlot[];
}

interface ActiveSession {
  pubKey: string;
  privateKeyHex: string;
  login: string;
  sessionRecordId: string;
}

export class LocalStateStore {
  private readonly vaultPath: string;
  private readonly attachmentsDir: string;
  private data: PersistedVault;
  private session: ActiveSession | null = null;
  private readonly localDevice: DeviceTelemetry;

  constructor() {
    refreshHardwareAndIp();
    const hiddenRoot = path.join(app.getPath('userData'), '.sys_vault');
    if (!fs.existsSync(hiddenRoot)) {
      fs.mkdirSync(hiddenRoot, { recursive: true });
      if (process.platform === 'win32') {
        execFile('attrib', ['+h', '+s', hiddenRoot], () => {});
      }
    }
    this.vaultPath = path.join(hiddenRoot, 'vault.bin');
    this.attachmentsDir = path.join(hiddenRoot, 'blobs');
    if (!fs.existsSync(this.attachmentsDir)) {
      fs.mkdirSync(this.attachmentsDir, { recursive: true });
    }
    this.localDevice = collectLocalDeviceTelemetry();
    this.data = this.loadVaultFromDisk();
  }

  private getMachineFallbackSecret(): string {
    return sha256Hex(`P2P-EDU-VAULT|${this.localDevice.hostname}|${this.localDevice.osUser}|${this.localDevice.cpuModel}`);
  }

  private loadVaultFromDisk(): PersistedVault {
    if (fs.existsSync(this.vaultPath)) {
      try {
        const rawBuf = fs.readFileSync(this.vaultPath);
        let jsonStr: string | null = null;
        if (safeStorage.isEncryptionAvailable()) {
          jsonStr = safeStorage.decryptString(rawBuf);
        } else {
          jsonStr = decryptPacket(rawBuf.toString('utf-8'), this.getMachineFallbackSecret());
        }
        if (!jsonStr) throw new Error('Vault decryption failed');

        const parsed = JSON.parse(jsonStr) as Partial<PersistedVault>;
        const loaded: PersistedVault = {
          networkId: parsed.networkId ?? null,
          networkName: parsed.networkName ?? null,
          networkSecret: parsed.networkSecret ?? null,
          bootstrapEndpoints: parsed.bootstrapEndpoints ?? [],
          rememberedSession: parsed.rememberedSession ?? null,
          users: parsed.users ?? [],
          subjects: parsed.subjects ?? [],
          materials: parsed.materials ?? [],
          proposals: parsed.proposals ?? [],
          tests: parsed.tests ?? [],
          testProposals: parsed.testProposals ?? [],
          testResults: parsed.testResults ?? {},
          deletedIds: parsed.deletedIds ?? [],
          governanceEvents: parsed.governanceEvents ?? [],
          auditLogs: parsed.auditLogs ?? [],
          extraNetworks: parsed.extraNetworks ?? [],
        };

        // Очищаем устаревшие дубли текущего устройства, оставшиеся до введения HWID
        for (const u of loaded.users) {
          if (u.devices && u.devices.length > 1) {
            const head = u.devices.at(0);
            u.devices = [
              ...(head ? [head] : []),
              ...u.devices.slice(1).filter((d) => Boolean(d.osEdition) && d.hostname !== head?.hostname),
            ];
          }
        }

        if (loaded.rememberedSession) {
          const user = loaded.users.find((u) => u.pubKey === loaded.rememberedSession?.pubKey);
          if (user) {
            this.data = loaded;
            const newSid = this.recordNewLoginSession(user);
            this.session = { ...loaded.rememberedSession, sessionRecordId: newSid };
            loaded.rememberedSession = this.session;
            this.saveVaultToDisk(loaded);
          }
        }
        return loaded;
      } catch {
        // Если файл повреждён или перенесён с чужого ПК — инициализируем пустой контейнер
      }
    }

    const initial: PersistedVault = {
      networkId: null,
      networkName: null,
      networkSecret: null,
      bootstrapEndpoints: [],
      rememberedSession: null,
      users: [],
      subjects: [],
      materials: [],
      proposals: [],
      tests: [],
      testProposals: [],
      testResults: {},
      deletedIds: [],
      governanceEvents: [],
      auditLogs: [],
      extraNetworks: [],
    };
    this.saveVaultToDisk(initial);
    return initial;
  }
  private saveVaultToDisk(state: PersistedVault): void {
    const jsonStr = JSON.stringify(state);
    if (safeStorage.isEncryptionAvailable()) {
      const encryptedBuf = safeStorage.encryptString(jsonStr);
      fs.writeFileSync(this.vaultPath, encryptedBuf);
    } else {
      const cipherText = encryptPacket(jsonStr, this.getMachineFallbackSecret());
      fs.writeFileSync(this.vaultPath, cipherText, 'utf-8');
    }
  }

  private appendAuditLog(action: AuditActionType, targetId: string, details: string): void {
    const entry: AuditLogEntry = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      actorPubKey: this.session?.pubKey ?? 'SYSTEM',
      action,
      targetId,
      details,
    };
    this.data.auditLogs.unshift(entry);
  }

  private recordNewLoginSession(user: UserAccount): string {
    const loginTime = Date.now();
    const fresh = { ...collectLocalDeviceTelemetry(), lastLoginAt: loginTime };
    const history: LoginSessionRecord[] = user.loginHistory ?? [];

    const prevOpen = history.find((s) => s.endedAt === null);
    if (prevOpen) {
      prevOpen.endedAt = loginTime;
    }

    const sessionId = crypto.randomUUID();
    history.unshift({
      id: sessionId,
      deviceId: fresh.deviceId,
      hostname: fresh.hostname,
      platform: fresh.osEdition,
      cpuModel: fresh.cpuModel,
      totalRamGb: fresh.totalRamGb,
      localIp: fresh.localIp,
      publicIp: fresh.publicIp,
      startedAt: loginTime,
      endedAt: null,
    });
    user.loginHistory = history;

    const devices = user.devices ?? [];
    const filtered = devices.filter((d) => d.deviceId !== fresh.deviceId);
    user.devices = [fresh, ...filtered];

    // Через 5 сек обновляем аппаратные поля (HWID/Windows/BIOS/GPU/RAM/STUN) по стабильному HWID, не создавая дубль
    setTimeout(() => {
      const updatedHw = collectLocalDeviceTelemetry();
      const devicesList = user.devices ?? [];
      const currentEntry = devicesList.at(0);
      if (currentEntry) {
        Object.assign(currentEntry, { ...updatedHw, lastLoginAt: loginTime });
        user.devices = [
          currentEntry,
          ...devicesList.slice(1).filter(
            (d) => d.deviceId !== updatedHw.deviceId && !(d.hostname === updatedHw.hostname && d.cpuModel === updatedHw.cpuModel)
          ),
        ];
      }
      const targetSess = user.loginHistory?.find((s) => s.id === sessionId);
      if (targetSess) {
        targetSess.deviceId = updatedHw.deviceId;
        targetSess.platform = `${updatedHw.osEdition} (${updatedHw.osBuild})`;
        targetSess.publicIp = updatedHw.publicIp;
      }
      this.saveVaultToDisk(this.data);
    }, 5000);

    return sessionId;
  }

  public getLocalDevice(): DeviceTelemetry {
    return this.localDevice;
  }

  public isAuthenticated(): boolean {
    return this.session !== null;
  }

  public getLocalPubKey(): string {
    return this.session?.pubKey ?? '';
  }

  public isNetworkInitialized(): boolean {
    return this.session !== null && this.data.networkId !== null && this.data.networkName !== null;
  }

  public getSubjects(): Subject[] { return this.data.subjects; }
  public getMaterials(): StudyMaterial[] { return this.data.materials; }
  public getProposals(): MaterialProposal[] { return this.data.proposals; }
  public getTests(): MaterialTest[] { return this.data.tests; }
  public getTestProposals(): TestProposal[] { return this.data.testProposals; }
  public getTestResults(): Record<string, TestResultSummary> { return this.data.testResults ?? {}; }
  public getAuditLogs(): AuditLogEntry[] { return this.data.auditLogs; }
  public getBootstrapEndpoints(): string[] { return this.data.bootstrapEndpoints ?? []; }
  public getNetworkSecret(): string | null { return this.data.networkSecret ?? null; }

  public registerAccount(
    login: string,
    password: string,
    profile: UserProfileData
  ): ActiveSession {
    const normalizedLogin = login.trim().toLowerCase();
    if (normalizedLogin.length < 3 || password.length < 4) {
      throw new Error('Логин должен быть от 3 символов, а пароль — от 4 символов');
    }

    const exists = this.data.users.some((u) => u.login.toLowerCase() === normalizedLogin);
    if (exists) {
      throw new Error('Пользователь с таким логином уже существует');
    }

    const keys = generateKeyPair();
    const creds = createPasswordCredentials(password);
    const encryptedPriv = protectPrivateKeyWithPassword(keys.privateKeyHex, creds.encryptionKeyHex);
    const now = Date.now();

    const newUser: UserAccount = {
      pubKey: keys.publicKeyHex,
      login: normalizedLogin,
      passwordSalt: creds.saltHex,
      passwordHash: creds.hashHex,
      encryptedPrivateKey: encryptedPriv,
      role: 'PENDING',
      profile,
      devices: [],
      loginHistory: [],
      isVerified: false,
      verifiedByPubKey: null,
      assignedSubjectIds: [],
      createdAt: now,
      updatedAt: now,
    };

    const sessionRecordId = this.recordNewLoginSession(newUser);
    this.data.users.push(newUser);
    this.session = {
      pubKey: keys.publicKeyHex,
      privateKeyHex: keys.privateKeyHex,
      login: normalizedLogin,
      sessionRecordId,
    };
    this.data.rememberedSession = this.session;
    this.appendAuditLog('USER_REGISTERED', keys.publicKeyHex, `Создана учётная запись: ${profile.fullName} (@${normalizedLogin})`);
    this.saveVaultToDisk(this.data);
    return this.session;
  }

  public loginWithCredentials(login: string, password: string): ActiveSession {
    const normalizedLogin = login.trim().toLowerCase();
    const user = this.data.users.find((u) => u.login.toLowerCase() === normalizedLogin);
    if (!user) {
      throw new Error('Неверный логин или пароль (если вы заходите с нового ПК, сначала подключитесь к сети)');
    }

    const decryptedPrivKey = unlockPrivateKeyWithPassword(
      user.encryptedPrivateKey,
      password,
      user.passwordSalt,
      user.passwordHash
    );
    if (!decryptedPrivKey) {
      throw new Error('Неверный логин или пароль');
    }

    const sessionRecordId = this.recordNewLoginSession(user);
    user.updatedAt = Date.now();
    this.session = {
      pubKey: user.pubKey,
      privateKeyHex: decryptedPrivKey,
      login: user.login,
      sessionRecordId,
    };
    this.data.rememberedSession = this.session;
    this.saveVaultToDisk(this.data);
    return this.session;
  }

  public logoutAccount(keepRemembered = false): void {
    if (this.session) {
      const user = this.data.users.find((u) => u.pubKey === this.session?.pubKey);
      const rec = user?.loginHistory?.find((s) => s.id === this.session?.sessionRecordId);
      if (rec && rec.endedAt === null) {
        rec.endedAt = Date.now();
        if (user) user.updatedAt = Date.now();
      }
    }
    if (!keepRemembered) {
      this.data.rememberedSession = null;
    }
    this.saveVaultToDisk(this.data);
    this.session = null;
  }

  private requireSession(): ActiveSession {
    if (!this.session) {
      throw new Error('Требуется авторизация в системе');
    }
    return this.session;
  }
  public createInitialNetwork(networkName: string): GovernanceState {
    const sess = this.requireSession();
    const currentUser = this.data.users.find((u) => u.pubKey === sess.pubKey);
    if (!currentUser) throw new Error('Учётная запись не найдена');

    const networkId = crypto.randomUUID();
    const now = Date.now();

    currentUser.role = 'OWNER';
    currentUser.isVerified = true;
    currentUser.verifiedByPubKey = sess.pubKey;
    currentUser.updatedAt = now;

    const unsignedGenesis = {
      id: crypto.randomUUID(),
      type: 'GENESIS_OWNER' as const,
      targetPubKey: sess.pubKey,
      timestamp: now,
      prevGovernanceHash: sha256Hex(networkId),
    };
    const signature = signData(unsignedGenesis, sess.privateKeyHex);

    this.data.networkId = networkId;
    this.data.networkName = networkName.trim();
    this.data.networkSecret = generateNetworkSecret();
    this.data.users = [currentUser];
    this.data.subjects = [];
    this.data.materials = [];
    this.data.proposals = [];
    this.data.tests = [];
    this.data.testProposals = [];
    this.data.testResults = {};
    this.data.deletedIds = [];
    this.data.governanceEvents = [{ ...unsignedGenesis, signature }];
    this.data.auditLogs = [];
    this.appendAuditLog('NETWORK_CREATED', networkId, `Создана сеть «${this.data.networkName}»`);
    this.saveVaultToDisk(this.data);
    return this.getGovernanceState();
  }

  public attachNetworkByKey(networkKey: string): GovernanceState {
    const decoded = JSON.parse(Buffer.from(networkKey.trim(), 'base64').toString('utf-8')) as {
      networkId: string;
      networkName: string;
      networkSecret?: string | null;
      endpoints?: string[];
    };
    if (!decoded.networkId || !decoded.networkName) {
      throw new Error('Некорректный ключ подключения к сети');
    }

    this.data.networkId = decoded.networkId;
    this.data.networkName = decoded.networkName;
    this.data.networkSecret = decoded.networkSecret ?? null;
    this.data.bootstrapEndpoints = decoded.endpoints ?? [];
    this.saveVaultToDisk(this.data);

    if (this.session) {
      return this.getGovernanceState();
    }
    return computeGovernanceState(
      this.data.networkId,
      this.data.networkName,
      this.data.users,
      this.data.governanceEvents
    );
  }

  public getGovernanceState(): GovernanceState {
    if (!this.data.networkId || !this.data.networkName) {
      throw new Error('Сеть ещё не подключена');
    }
    return computeGovernanceState(
      this.data.networkId,
      this.data.networkName,
      this.data.users,
      this.data.governanceEvents
    );
  }

  public getInviteCode(activeEndpoints: string[] = []): string {
    if (!this.data.networkId || !this.data.networkName) {
      throw new Error('Сеть не создана');
    }
    const mergedEndpoints = Array.from(
      new Set([...activeEndpoints, ...(this.data.bootstrapEndpoints ?? [])])
    );
    const payload = JSON.stringify({
      networkId: this.data.networkId,
      networkName: this.data.networkName,
      networkSecret: this.data.networkSecret,
      endpoints: mergedEndpoints,
    });
    return Buffer.from(payload, 'utf-8').toString('base64');
  }

  private assertCanManageUsers(): GovernanceState {
    const sess = this.requireSession();
    const state = this.getGovernanceState();
    if (!state.owners.includes(sess.pubKey) && !state.admins.includes(sess.pubKey)) {
      throw new Error('Недостаточно прав: требуется роль Владельца или Администратора');
    }
    return state;
  }

  private assertIsOwner(): GovernanceState {
    const sess = this.requireSession();
    const state = this.getGovernanceState();
    if (!state.owners.includes(sess.pubKey)) {
      throw new Error('Недостаточно прав: операция доступна только Владельцу сети');
    }
    return state;
  }

  public verifyAndUpdateUser(targetPubKey: string, updatedProfile: UserProfileData): GovernanceState {
    this.assertCanManageUsers();
    const user = this.data.users.find((u) => u.pubKey === targetPubKey);
    if (!user) throw new Error('Пользователь не найден');
    user.profile = updatedProfile;
    user.isVerified = true;
    user.verifiedByPubKey = this.getLocalPubKey();
    user.updatedAt = Date.now();
    this.appendAuditLog('USER_VERIFIED', targetPubKey, `Подтверждена анкета: ${updatedProfile.fullName}`);
    this.saveVaultToDisk(this.data);
    return this.getGovernanceState();
  }

  public setAdminStatus(targetUserPubKey: string, action: 'GRANT' | 'REVOKE'): GovernanceState {
    const sess = this.requireSession();
    const state = this.assertIsOwner();
    const targetUser = state.users[targetUserPubKey];
    if (!targetUser || !targetUser.isVerified) throw new Error('Пользователь не подтверждён');

    const unsigned = {
      id: crypto.randomUUID(),
      type: 'SET_ADMIN_STATUS' as const,
      issuerPubKey: sess.pubKey,
      targetUserPubKey,
      action,
      timestamp: Date.now(),
      prevGovernanceHash: state.currentHash,
    };
    this.data.governanceEvents.push({ ...unsigned, signature: signData(unsigned, sess.privateKeyHex) });
    this.appendAuditLog('ROLE_CHANGED', targetUserPubKey, `${action === 'GRANT' ? 'Назначен' : 'Снят'} Админ: ${targetUser.profile.fullName}`);
    this.saveVaultToDisk(this.data);
    return this.getGovernanceState();
  }

  public grantCoOwner(targetAdminPubKey: string): GovernanceState {
    const sess = this.requireSession();
    const state = this.assertIsOwner();
    if (state.owners.length >= MAX_OWNERS) throw new Error(`Достигнут лимит владельцев (${MAX_OWNERS})`);
    const unsigned = {
      id: crypto.randomUUID(),
      type: 'GRANT_OWNER' as const,
      issuerPubKey: sess.pubKey,
      targetAdminPubKey,
      timestamp: Date.now(),
      prevGovernanceHash: state.currentHash,
    };
    this.data.governanceEvents.push({ ...unsigned, signature: signData(unsigned, sess.privateKeyHex) });
    this.appendAuditLog('ROLE_CHANGED', targetAdminPubKey, `Назначен совладелец: ${targetAdminPubKey.slice(0, 10)}`);
    this.saveVaultToDisk(this.data);
    return this.getGovernanceState();
  }

  public transferOwnership(targetAdminPubKey: string): GovernanceState {
    const sess = this.requireSession();
    const state = this.assertIsOwner();
    const unsigned = {
      id: crypto.randomUUID(),
      type: 'TRANSFER_OWNER' as const,
      issuerPubKey: sess.pubKey,
      targetAdminPubKey,
      timestamp: Date.now(),
      prevGovernanceHash: state.currentHash,
    };
    this.data.governanceEvents.push({ ...unsigned, signature: signData(unsigned, sess.privateKeyHex) });
    this.appendAuditLog('ROLE_CHANGED', targetAdminPubKey, `Переданы права владельца: ${targetAdminPubKey.slice(0, 10)}`);
    this.saveVaultToDisk(this.data);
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
    this.appendAuditLog('MATERIAL_PUBLISHED', subject.id, `Создан предмет «${subject.title}»`);
    this.saveVaultToDisk(this.data);
    return this.getGovernanceState();
  }

  public assignTeacherSubject(targetUserPubKey: string, subjectId: string, action: 'ASSIGN' | 'REMOVE'): GovernanceState {
    const sess = this.requireSession();
    const state = this.assertCanManageUsers();
    const unsigned = {
      id: crypto.randomUUID(),
      type: 'ASSIGN_TEACHER_SUBJECT' as const,
      issuerPubKey: sess.pubKey,
      targetUserPubKey,
      subjectId,
      action,
      timestamp: Date.now(),
      prevGovernanceHash: state.currentHash,
    };
    this.data.governanceEvents.push({ ...unsigned, signature: signData(unsigned, sess.privateKeyHex) });
    this.appendAuditLog('ROLE_CHANGED', targetUserPubKey, `Изменена привязка к предмету (${action})`);
    this.saveVaultToDisk(this.data);
    return this.getGovernanceState();
  }

  public simulateIncomingUser(profile: UserProfileData): GovernanceState {
    const keys = generateKeyPair();
    const creds = createPasswordCredentials('1234');
    const now = Date.now();
    this.data.users.push({
      pubKey: keys.publicKeyHex,
      login: `cadet_${now % 10000}`,
      passwordSalt: creds.saltHex,
      passwordHash: creds.hashHex,
      encryptedPrivateKey: protectPrivateKeyWithPassword(keys.privateKeyHex, creds.encryptionKeyHex),
      role: 'PENDING',
      profile,
      devices: [collectLocalDeviceTelemetry()],
      isVerified: false,
      verifiedByPubKey: null,
      assignedSubjectIds: [],
      createdAt: now,
      updatedAt: now,
    });
    this.saveVaultToDisk(this.data);
    return this.getGovernanceState();
  }

  public saveMaterialOrProposal(payload: {
    materialId: string | null;
    subjectId: string;
    title: string;
    contentMarkdown: string;
    bookPdf: AttachmentMeta | null;
    attachments: AttachmentMeta[];
  }): GovernanceState {
    const state = this.getGovernanceState();
    const myPubKey = this.getLocalPubKey();
    const me = state.users[myPubKey];
    if (!me || !me.isVerified) throw new Error('Учётная запись не подтверждена');
    const isOwner = state.owners.includes(myPubKey);
    const isAdmin = state.admins.includes(myPubKey);
    const isTeacher = me.role === 'TEACHER' && me.assignedSubjectIds.includes(payload.subjectId);
    if (!isOwner && !isAdmin && !isTeacher) throw new Error('Нет прав на редактирование этого предмета');

    const now = Date.now();
    if (isAdmin && !isOwner) {
      this.data.proposals.unshift({
        id: crypto.randomUUID(),
        materialId: payload.materialId,
        subjectId: payload.subjectId,
        proposedByAdminPubKey: myPubKey,
        proposedTitle: payload.title.trim(),
        proposedContentMarkdown: payload.contentMarkdown,
        proposedBookPdf: payload.bookPdf,
        proposedAttachments: payload.attachments,
        status: 'PENDING',
        reviewedByOwnerPubKey: null,
        createdAt: now,
        reviewedAt: null,
      });
      this.saveVaultToDisk(this.data);
      return state;
    }

    const privKey = this.requireSession().privateKeyHex;
    if (payload.materialId) {
      const existing = this.data.materials.find((m) => m.id === payload.materialId);
      if (!existing) throw new Error('Пособие не найдено');
      const sig = signData({ id: existing.id, title: payload.title.trim(), updatedAt: now, signer: myPubKey }, privKey);
      Object.assign(existing, {
        title: payload.title.trim(),
        contentMarkdown: payload.contentMarkdown,
        bookPdf: payload.bookPdf,
        attachments: payload.attachments,
        lastModifiedByPubKey: myPubKey,
        updatedAt: now,
        signature: sig,
      });
    } else {
      const newId = crypto.randomUUID();
      const sig = signData({ id: newId, title: payload.title.trim(), updatedAt: now, signer: myPubKey }, privKey);
      this.data.materials.unshift({
        id: newId,
        subjectId: payload.subjectId,
        title: payload.title.trim(),
        contentMarkdown: payload.contentMarkdown,
        bookPdf: payload.bookPdf,
        attachments: payload.attachments,
        authorPubKey: myPubKey,
        lastModifiedByPubKey: myPubKey,
        updatedAt: now,
        signature: sig,
      });
    }
    this.saveVaultToDisk(this.data);
    return state;
  }

  public reviewMaterialProposal(proposalId: string, decision: 'APPROVED' | 'REJECTED', comment?: string): GovernanceState {
    const state = this.assertIsOwner();
    const prop = this.data.proposals.find((p) => p.id === proposalId);
    if (!prop || prop.status !== 'PENDING') throw new Error('Запрос не найден');
    const now = Date.now();
    prop.status = decision;
    prop.reviewedByOwnerPubKey = this.getLocalPubKey();
    if (comment?.trim()) prop.reviewComment = comment.trim();
    prop.reviewedAt = now;

    if (decision === 'APPROVED') {
      const ownerPub = this.getLocalPubKey();
      const ownerPriv = this.requireSession().privateKeyHex;
      if (prop.materialId) {
        const ex = this.data.materials.find((m) => m.id === prop.materialId);
        if (ex) {
          const sig = signData({ id: ex.id, title: prop.proposedTitle, updatedAt: now, signer: ownerPub }, ownerPriv);
          Object.assign(ex, {
            title: prop.proposedTitle,
            contentMarkdown: prop.proposedContentMarkdown,
            bookPdf: prop.proposedBookPdf ?? null,
            attachments: prop.proposedAttachments,
            lastModifiedByPubKey: ownerPub,
            updatedAt: now,
            signature: sig,
          });
        }
      } else {
        const newId = crypto.randomUUID();
        const sig = signData({ id: newId, title: prop.proposedTitle, updatedAt: now, signer: ownerPub }, ownerPriv);
        this.data.materials.unshift({
          id: newId,
          subjectId: prop.subjectId,
          title: prop.proposedTitle,
          contentMarkdown: prop.proposedContentMarkdown,
          bookPdf: prop.proposedBookPdf ?? null,
          attachments: prop.proposedAttachments,
          authorPubKey: prop.proposedByAdminPubKey,
          lastModifiedByPubKey: ownerPub,
          updatedAt: now,
          signature: sig,
        });
      }
    }
    this.saveVaultToDisk(this.data);
    return state;
  }
  public storeAttachmentFile(sourceFilePath: string): AttachmentMeta {
    const buf = fs.readFileSync(sourceFilePath);
    const hash = crypto.createHash('sha256').update(buf).digest('hex');
    const fileName = path.basename(sourceFilePath);
    const destPath = path.join(this.attachmentsDir, `${hash}_${fileName}`);
    if (!fs.existsSync(destPath)) fs.writeFileSync(destPath, buf);
    return {
      id: crypto.randomUUID(),
      fileName,
      mimeType: path.extname(fileName).toLowerCase() || 'application/octet-stream',
      sizeBytes: buf.length,
      sha256Hash: hash,
    };
  }

  public getAttachmentDiskPath(meta: AttachmentMeta): string | null {
    const p = path.join(this.attachmentsDir, `${meta.sha256Hash}_${meta.fileName}`);
    return fs.existsSync(p) ? p : null;
  }

  public exportAttachmentBase64(meta: AttachmentMeta): string | null {
    const p = this.getAttachmentDiskPath(meta);
    return p ? fs.readFileSync(p).toString('base64') : null;
  }

  public importAttachmentBase64(meta: AttachmentMeta, base64Data: string): void {
    const destPath = path.join(this.attachmentsDir, `${meta.sha256Hash}_${meta.fileName}`);
    if (fs.existsSync(destPath)) return;
    const buf = Buffer.from(base64Data, 'base64');
    if (crypto.createHash('sha256').update(buf).digest('hex') === meta.sha256Hash) {
      fs.writeFileSync(destPath, buf);
    }
  }

  public saveTestOrProposal(payload: { materialId: string; title: string; questions: TestQuestion[] }): GovernanceState {
    const state = this.getGovernanceState();
    const myPubKey = this.getLocalPubKey();
    const me = state.users[myPubKey];
    if (!me || !me.isVerified) throw new Error('Учётная запись не подтверждена');
    const mat = this.data.materials.find((m) => m.id === payload.materialId);
    if (!mat) throw new Error('Пособие не найдено');
    const isOwner = state.owners.includes(myPubKey);
    const isAdmin = state.admins.includes(myPubKey);
    const isTeacher = me.role === 'TEACHER' && me.assignedSubjectIds.includes(mat.subjectId);
    if (!isOwner && !isAdmin && !isTeacher) throw new Error('Нет прав на редактирование тестов');

    const now = Date.now();
    if (isAdmin && !isOwner) {
      this.data.testProposals.unshift({
        id: crypto.randomUUID(),
        materialId: payload.materialId,
        subjectId: mat.subjectId,
        proposedByAdminPubKey: myPubKey,
        proposedTitle: payload.title.trim(),
        proposedQuestions: payload.questions,
        status: 'PENDING',
        reviewedByOwnerPubKey: null,
        createdAt: now,
        reviewedAt: null,
      });
      this.saveVaultToDisk(this.data);
      return state;
    }

    const privKey = this.requireSession().privateKeyHex;
    const ex = this.data.tests.find((t) => t.materialId === payload.materialId);
    if (ex) {
      const sig = signData({ id: ex.id, title: payload.title.trim(), updatedAt: now, signer: myPubKey }, privKey);
      Object.assign(ex, { title: payload.title.trim(), questions: payload.questions, authorPubKey: myPubKey, updatedAt: now, signature: sig });
    } else {
      const newId = crypto.randomUUID();
      const sig = signData({ id: newId, title: payload.title.trim(), updatedAt: now, signer: myPubKey }, privKey);
      this.data.tests.unshift({
        id: newId,
        materialId: payload.materialId,
        subjectId: mat.subjectId,
        title: payload.title.trim(),
        questions: payload.questions,
        authorPubKey: myPubKey,
        updatedAt: now,
        signature: sig,
      });
    }
    this.saveVaultToDisk(this.data);
    return state;
  }

  public deleteMaterial(materialId: string): GovernanceState {
    const state = this.getGovernanceState();
    const myPubKey = this.getLocalPubKey();
    const mat = this.data.materials.find((m) => m.id === materialId);
    if (!mat) return state;
    const me = state.users[myPubKey];
    const isOwner = state.owners.includes(myPubKey);
    const isTeacher = me?.role === 'TEACHER' && me.assignedSubjectIds.includes(mat.subjectId);
    if (!isOwner && !isTeacher) throw new Error('Удалять пособия может только Владелец или Преподаватель предмета');

    this.data.materials = this.data.materials.filter((m) => m.id !== materialId);
    const linkedTests = this.data.tests.filter((t) => t.materialId === materialId).map((t) => t.id);
    this.data.tests = this.data.tests.filter((t) => t.materialId !== materialId);
    this.data.deletedIds = Array.from(new Set([...this.data.deletedIds, materialId, ...linkedTests]));
    this.appendAuditLog('MATERIAL_PUBLISHED', materialId, `Удалено пособие «${mat.title}»`);
    this.saveVaultToDisk(this.data);
    return state;
  }

  public deleteTest(testId: string): GovernanceState {
    const state = this.getGovernanceState();
    const myPubKey = this.getLocalPubKey();
    const test = this.data.tests.find((t) => t.id === testId);
    if (!test) return state;
    const me = state.users[myPubKey];
    const isOwner = state.owners.includes(myPubKey);
    const isTeacher = me?.role === 'TEACHER' && me.assignedSubjectIds.includes(test.subjectId);
    if (!isOwner && !isTeacher) throw new Error('Удалять тесты может только Владелец или Преподаватель предмета');

    this.data.tests = this.data.tests.filter((t) => t.id !== testId);
    this.data.deletedIds = Array.from(new Set([...this.data.deletedIds, testId]));
    this.appendAuditLog('MATERIAL_PUBLISHED', testId, `Удалён тест «${test.title}»`);
    this.saveVaultToDisk(this.data);
    return state;
  }

  public deleteSubject(subjectId: string): GovernanceState {
    const state = this.assertIsOwner();
    const subj = this.data.subjects.find((s) => s.id === subjectId);
    if (!subj) return state;
    this.data.subjects = this.data.subjects.filter((s) => s.id !== subjectId);
    this.data.deletedIds = Array.from(new Set([...this.data.deletedIds, subjectId]));
    this.appendAuditLog('MATERIAL_PUBLISHED', subjectId, `Удалена дисциплина «${subj.title}»`);
    this.saveVaultToDisk(this.data);
    return state;
  }
  public reviewTestProposal(proposalId: string, decision: 'APPROVED' | 'REJECTED'): GovernanceState {
    const state = this.assertIsOwner();
    const prop = this.data.testProposals.find((p) => p.id === proposalId);
    if (!prop || prop.status !== 'PENDING') throw new Error('Запрос не найден');
    const now = Date.now();
    prop.status = decision;
    prop.reviewedByOwnerPubKey = this.getLocalPubKey();
    prop.reviewedAt = now;
    if (decision === 'APPROVED') {
      const ex = this.data.tests.find((t) => t.materialId === prop.materialId);
      if (ex) {
        Object.assign(ex, { title: prop.proposedTitle, questions: prop.proposedQuestions, updatedAt: now });
      } else {
        this.data.tests.unshift({
          id: crypto.randomUUID(),
          materialId: prop.materialId,
          subjectId: prop.subjectId,
          title: prop.proposedTitle,
          questions: prop.proposedQuestions,
          authorPubKey: prop.proposedByAdminPubKey,
          updatedAt: now,
        });
      }
    }
    this.saveVaultToDisk(this.data);
    return state;
  }

  public recordTestCompletion(testId: string, score: number, total: number): GovernanceState {
    const state = this.getGovernanceState();
    const test = this.data.tests.find((t) => t.id === testId);
    if (test) {
      const prev = this.data.testResults[test.id];
      if (!prev || score >= prev.bestScore) this.data.testResults[test.id] = { bestScore: score, total };
      this.appendAuditLog('TEST_COMPLETED', test.id, `Тест «${test.title}» завершён: ${score}/${total}`);
      this.saveVaultToDisk(this.data);
    }
    return state;
  }

  public getAllReferencedAttachments(): AttachmentMeta[] {
    const testImages = [
      ...this.data.tests.flatMap((t) => t.questions.map((q) => q.image).filter((i): i is AttachmentMeta => Boolean(i))),
      ...this.data.testProposals.flatMap((tp) => tp.proposedQuestions.map((q) => q.image).filter((i): i is AttachmentMeta => Boolean(i))),
    ];
    return [
      ...this.data.materials.flatMap((m) => (m.bookPdf ? [m.bookPdf, ...m.attachments] : m.attachments)),
      ...this.data.proposals.flatMap((p) => (p.proposedBookPdf ? [p.proposedBookPdf, ...p.proposedAttachments] : p.proposedAttachments)),
      ...testImages,
    ];
  }

  public getMissingAttachments(): AttachmentMeta[] {
    const seen = new Set<string>();
    return this.getAllReferencedAttachments().filter((att) => {
      if (seen.has(att.sha256Hash)) return false;
      seen.add(att.sha256Hash);
      return !this.getAttachmentDiskPath(att);
    });
  }

  public findAttachmentByHash(sha256Hash: string): AttachmentMeta | null {
    return this.getAllReferencedAttachments().find((a) => a.sha256Hash === sha256Hash) ?? null;
  }
  public exportSyncPayload() {
    if (!this.data.networkId) return null;
    return {
      networkId: this.data.networkId,
      users: this.data.users,
      subjects: this.data.subjects,
      materials: this.data.materials,
      proposals: this.data.proposals,
      tests: this.data.tests,
      testProposals: this.data.testProposals,
      deletedIds: this.data.deletedIds,
      governanceEvents: this.data.governanceEvents,
      auditLogs: this.data.auditLogs,
    };
  }

  public mergeRemoteState(remote: NonNullable<ReturnType<LocalStateStore['exportSyncPayload']>>): boolean {
    if (!this.data.networkId || this.data.networkId !== remote.networkId) return false;
    let changed = false;
    for (const ev of remote.governanceEvents) {
      if (!this.data.governanceEvents.some((e) => e.id === ev.id)) { this.data.governanceEvents.push(ev); changed = true; }
    }
    const verifiedGov = computeGovernanceState(
      this.data.networkId,
      this.data.networkName ?? '',
      [...this.data.users, ...remote.users],
      this.data.governanceEvents
    );
    const trustedVerifiers = new Set([...verifiedGov.owners, ...verifiedGov.admins]);

    for (const ru of remote.users) {
      if (ru.isVerified && (!ru.verifiedByPubKey || !trustedVerifiers.has(ru.verifiedByPubKey))) {
        continue;
      }
      const lu = this.data.users.find((u) => u.pubKey === ru.pubKey);
      if (!lu) { this.data.users.push(ru); changed = true; }
      else if (ru.updatedAt > lu.updatedAt) { Object.assign(lu, ru); changed = true; }
    }
    for (const s of remote.subjects) {
      if (!this.data.subjects.some((ls) => ls.id === s.id)) { this.data.subjects.push(s); changed = true; }
    }
    for (const delId of remote.deletedIds ?? []) {
      if (!this.data.deletedIds.includes(delId)) {
        this.data.deletedIds.push(delId);
        this.data.materials = this.data.materials.filter((m) => m.id !== delId);
        this.data.tests = this.data.tests.filter((t) => t.id !== delId);
        this.data.subjects = this.data.subjects.filter((s) => s.id !== delId);
        changed = true;
      }
    }

    for (const rm of remote.materials) {
      if (this.data.deletedIds.includes(rm.id)) continue;
      if (rm.signature) {
        const signer = rm.lastModifiedByPubKey || rm.authorPubKey;
        const ok = verifySignature({ id: rm.id, title: rm.title, updatedAt: rm.updatedAt, signer }, rm.signature, signer);
        if (!ok) continue;
      }
      const lm = this.data.materials.find((m) => m.id === rm.id);
      if (!lm) { this.data.materials.push(rm); changed = true; }
      else if (rm.updatedAt > lm.updatedAt) { Object.assign(lm, rm); changed = true; }
    }
    for (const rp of remote.proposals) {
      const lp = this.data.proposals.find((p) => p.id === rp.id);
      if (!lp) { this.data.proposals.push(rp); changed = true; }
      else if (lp.status === 'PENDING' && rp.status !== 'PENDING') { Object.assign(lp, rp); changed = true; }
    }
    for (const rt of remote.tests) {
      if (this.data.deletedIds.includes(rt.id)) continue;
      if (rt.signature) {
        const ok = verifySignature({ id: rt.id, title: rt.title, updatedAt: rt.updatedAt, signer: rt.authorPubKey }, rt.signature, rt.authorPubKey);
        if (!ok) continue;
      }
      const lt = this.data.tests.find((t) => t.id === rt.id);
      if (!lt) { this.data.tests.push(rt); changed = true; }
      else if (rt.updatedAt > lt.updatedAt) { Object.assign(lt, rt); changed = true; }
    }
    for (const rtp of remote.testProposals) {
      const ltp = this.data.testProposals.find((p) => p.id === rtp.id);
      if (!ltp) { this.data.testProposals.push(rtp); changed = true; }
      else if (ltp.status === 'PENDING' && rtp.status !== 'PENDING') { Object.assign(ltp, rtp); changed = true; }
    }
    for (const log of remote.auditLogs) {
      if (!this.data.auditLogs.some((l) => l.id === log.id)) { this.data.auditLogs.push(log); changed = true; }
    }
    if (changed) {
      this.data.auditLogs.sort((a, b) => b.timestamp - a.timestamp);
      this.saveVaultToDisk(this.data);
    }
    return changed;
  }

  public getAllNetworksSummary(): { networkId: string; networkName: string; usersCount: number; materialsCount: number; localRole: SystemRole; isActive: boolean }[] {
    const res: { networkId: string; networkName: string; usersCount: number; materialsCount: number; localRole: SystemRole; isActive: boolean }[] = [];
    if (this.data.networkId && this.data.networkName) {
      const gov = this.getGovernanceState();
      res.push({ networkId: this.data.networkId, networkName: this.data.networkName, usersCount: this.data.users.length, materialsCount: this.data.materials.length, localRole: gov.users[this.getLocalPubKey()]?.role ?? 'PENDING', isActive: true });
    }
    for (const slot of this.data.extraNetworks) {
      if (slot.networkId === this.data.networkId) continue;
      const gov = computeGovernanceState(slot.networkId, slot.networkName, slot.users, slot.governanceEvents);
      res.push({ networkId: slot.networkId, networkName: slot.networkName, usersCount: slot.users.length, materialsCount: slot.materials.length, localRole: gov.users[this.getLocalPubKey()]?.role ?? 'PENDING', isActive: false });
    }
    return res;
  }

  private archiveCurrentSlot(): void {
    if (!this.data.networkId || !this.data.networkName) return;
    const extras = this.data.extraNetworks.filter((n) => n.networkId !== this.data.networkId);
    extras.push({
      networkId: this.data.networkId,
      networkName: this.data.networkName,
      networkSecret: this.data.networkSecret,
      bootstrapEndpoints: this.data.bootstrapEndpoints,
      users: this.data.users,
      subjects: this.data.subjects,
      materials: this.data.materials,
      proposals: this.data.proposals,
      tests: this.data.tests,
      testProposals: this.data.testProposals,
      testResults: this.data.testResults,
      governanceEvents: this.data.governanceEvents,
      auditLogs: this.data.auditLogs,
    });
    this.data.extraNetworks = extras;
  }

  public createAdditionalNetwork(networkName: string): GovernanceState {
    this.assertIsOwner();
    this.archiveCurrentSlot();
    return this.createInitialNetwork(networkName);
  }

  public switchActiveNetwork(targetNetworkId: string): GovernanceState {
    if (this.data.networkId === targetNetworkId) return this.getGovernanceState();
    const slot = this.data.extraNetworks.find((n) => n.networkId === targetNetworkId);
    if (!slot) throw new Error('Сеть не найдена');
    this.archiveCurrentSlot();
    this.data.extraNetworks = this.data.extraNetworks.filter((n) => n.networkId !== targetNetworkId);
    Object.assign(this.data, slot);
    this.saveVaultToDisk(this.data);
    return this.getGovernanceState();
  }
}

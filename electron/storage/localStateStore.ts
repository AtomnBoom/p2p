import { app } from 'electron';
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
import { GovernanceEvent, MAX_OWNERS } from '../../shared/types/governance';
import { UserAccount, UserProfileData } from '../../shared/types/user';
import { generateKeyPair, KeyPair, sha256Hex, signData } from '../crypto/keys';
import { computeGovernanceState, GovernanceState } from '../core/governanceEngine';

interface PersistedStorage {
  keyPair: KeyPair;
  networkId: string | null;
  networkName: string | null;
  bootstrapEndpoints: string[];
  users: UserAccount[];
  subjects: Subject[];
  materials: StudyMaterial[];
  proposals: MaterialProposal[];
  tests: MaterialTest[];
  testProposals: TestProposal[];
  governanceEvents: GovernanceEvent[];
  auditLogs: AuditLogEntry[];
}

export class LocalStateStore {
  private readonly filePath: string;
  private readonly attachmentsDir: string;
  private data: PersistedStorage;

  constructor() {
    const userDataDir = app.getPath('userData');
    this.filePath = path.join(userDataDir, 'p2p-edu-state.json');
    this.attachmentsDir = path.join(userDataDir, 'attachments');
    if (!fs.existsSync(this.attachmentsDir)) {
      fs.mkdirSync(this.attachmentsDir, { recursive: true });
    }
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
        bootstrapEndpoints: parsed.bootstrapEndpoints ?? [],
        users: parsed.users ?? [],
        subjects: parsed.subjects ?? [],
        materials: parsed.materials ?? [],
        proposals: parsed.proposals ?? [],
        tests: parsed.tests ?? [],
        testProposals: parsed.testProposals ?? [],
        governanceEvents: parsed.governanceEvents ?? [],
        auditLogs: parsed.auditLogs ?? [],
      };
    }

    const initial: PersistedStorage = {
      keyPair: generateKeyPair(),
      networkId: null,
      networkName: null,
      bootstrapEndpoints: [],
      users: [],
      subjects: [],
      materials: [],
      proposals: [],
      tests: [],
      testProposals: [],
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

  public getMaterials(): StudyMaterial[] {
    return this.data.materials;
  }

  public getProposals(): MaterialProposal[] {
    return this.data.proposals;
  }

  public getTests(): MaterialTest[] {
    return this.data.tests;
  }

  public getTestProposals(): TestProposal[] {
    return this.data.testProposals;
  }

  public getAuditLogs(): AuditLogEntry[] {
    return this.data.auditLogs;
  }

  public getAttachmentsDir(): string {
    return this.attachmentsDir;
  }

  public getBootstrapEndpoints(): string[] {
    return this.data.bootstrapEndpoints ?? [];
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
      genesisPubKey: this.data.keyPair.publicKeyHex,
      endpoints: mergedEndpoints,
    });
    return Buffer.from(payload, 'utf-8').toString('base64');
  }

  public joinNetworkByInvite(inviteCode: string, profile: UserProfileData): GovernanceState {
    const decoded = JSON.parse(Buffer.from(inviteCode.trim(), 'base64').toString('utf-8')) as {
      networkId: string;
      networkName: string;
      genesisPubKey: string;
      endpoints?: string[];
    };
    this.data.bootstrapEndpoints = decoded.endpoints ?? [];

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
    if (!me || !me.isVerified) {
      throw new Error('Ваша учётная запись ещё не подтверждена');
    }

    const isOwner = state.owners.includes(myPubKey);
    const isAdmin = state.admins.includes(myPubKey);
    const isSubjectTeacher =
      me.role === 'TEACHER' && me.assignedSubjectIds.includes(payload.subjectId);

    if (!isOwner && !isAdmin && !isSubjectTeacher) {
      throw new Error('Редактировать материалы может только преподаватель этого предмета');
    }

    const now = Date.now();

    // Админ (не являющийся Владельцем) создаёт запрос на премодерацию
    if (isAdmin && !isOwner) {
      const proposal: MaterialProposal = {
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
      };
      this.data.proposals.unshift(proposal);
      this.appendAuditLog(
        'PROPOSAL_CREATED',
        proposal.id,
        `Администратор создал запрос на публикацию/правку пособия «${proposal.proposedTitle}»`
      );
      this.saveToDisk(this.data);
      return state;
    }

    // Преподаватель своего предмета или Владелец публикует напрямую
    if (payload.materialId) {
      const existing = this.data.materials.find((m) => m.id === payload.materialId);
      if (!existing) throw new Error('Редактируемое пособие не найдено');
      existing.title = payload.title.trim();
      existing.contentMarkdown = payload.contentMarkdown;
      existing.bookPdf = payload.bookPdf;
      existing.attachments = payload.attachments;
      existing.lastModifiedByPubKey = myPubKey;
      existing.updatedAt = now;
      this.appendAuditLog('MATERIAL_PUBLISHED', existing.id, `Обновлено пособие «${existing.title}»`);
    } else {
      const created: StudyMaterial = {
        id: crypto.randomUUID(),
        subjectId: payload.subjectId,
        title: payload.title.trim(),
        contentMarkdown: payload.contentMarkdown,
        bookPdf: payload.bookPdf,
        attachments: payload.attachments,
        authorPubKey: myPubKey,
        lastModifiedByPubKey: myPubKey,
        updatedAt: now,
      };
      this.data.materials.unshift(created);
      this.appendAuditLog('MATERIAL_PUBLISHED', created.id, `Опубликовано новое пособие «${created.title}»`);
    }

    this.saveToDisk(this.data);
    return state;
  }

  public reviewMaterialProposal(
    proposalId: string,
    decision: 'APPROVED' | 'REJECTED',
    comment?: string
  ): GovernanceState {
    const state = this.assertIsOwner();
    const proposal = this.data.proposals.find((p) => p.id === proposalId);
    if (!proposal || proposal.status !== 'PENDING') {
      throw new Error('Запрос не найден или уже рассмотрен');
    }

    const now = Date.now();
    const myPubKey = this.getLocalPubKey();
    proposal.status = decision;
    proposal.reviewedByOwnerPubKey = myPubKey;
    if (comment?.trim()) proposal.reviewComment = comment.trim();
    proposal.reviewedAt = now;

    if (decision === 'APPROVED') {
      if (proposal.materialId) {
        const existing = this.data.materials.find((m) => m.id === proposal.materialId);
        if (existing) {
          existing.title = proposal.proposedTitle;
          existing.contentMarkdown = proposal.proposedContentMarkdown;
          existing.bookPdf = proposal.proposedBookPdf ?? null;
          existing.attachments = proposal.proposedAttachments;
          existing.lastModifiedByPubKey = proposal.proposedByAdminPubKey;
          existing.updatedAt = now;
        }
      } else {
        this.data.materials.unshift({
          id: crypto.randomUUID(),
          subjectId: proposal.subjectId,
          title: proposal.proposedTitle,
          contentMarkdown: proposal.proposedContentMarkdown,
          bookPdf: proposal.proposedBookPdf ?? null,
          attachments: proposal.proposedAttachments,
          authorPubKey: proposal.proposedByAdminPubKey,
          lastModifiedByPubKey: proposal.proposedByAdminPubKey,
          updatedAt: now,
        });
      }
    }

    this.appendAuditLog(
      'PROPOSAL_REVIEWED',
      proposal.id,
      decision === 'APPROVED'
        ? `Владелец одобрил публикацию пособия «${proposal.proposedTitle}»`
        : `Владелец отклонил правку пособия «${proposal.proposedTitle}»`
    );
    this.saveToDisk(this.data);
    return state;
  }
  public storeAttachmentFile(sourceFilePath: string): AttachmentMeta {
    const fileBuffer = fs.readFileSync(sourceFilePath);
    const hash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
    const fileName = path.basename(sourceFilePath);
    const destPath = path.join(this.attachmentsDir, `${hash}_${fileName}`);
    if (!fs.existsSync(destPath)) {
      fs.writeFileSync(destPath, fileBuffer);
    }

    return {
      id: crypto.randomUUID(),
      fileName,
      mimeType: path.extname(fileName).toLowerCase() || 'application/octet-stream',
      sizeBytes: fileBuffer.length,
      sha256Hash: hash,
    };
  }

  public getAttachmentDiskPath(meta: AttachmentMeta): string | null {
    const exactPath = path.join(this.attachmentsDir, `${meta.sha256Hash}_${meta.fileName}`);
    return fs.existsSync(exactPath) ? exactPath : null;
  }

  public exportAttachmentBase64(meta: AttachmentMeta): string | null {
    const diskPath = this.getAttachmentDiskPath(meta);
    if (!diskPath) return null;
    return fs.readFileSync(diskPath).toString('base64');
  }

  public importAttachmentBase64(meta: AttachmentMeta, base64Data: string): void {
    const destPath = path.join(this.attachmentsDir, `${meta.sha256Hash}_${meta.fileName}`);
    if (fs.existsSync(destPath)) return;
    const buf = Buffer.from(base64Data, 'base64');
    const actualHash = crypto.createHash('sha256').update(buf).digest('hex');
    if (actualHash === meta.sha256Hash) {
      fs.writeFileSync(destPath, buf);
    }
  }

  public saveTestOrProposal(payload: {
    materialId: string;
    title: string;
    questions: TestQuestion[];
  }): GovernanceState {
    const state = this.getGovernanceState();
    const myPubKey = this.getLocalPubKey();
    const me = state.users[myPubKey];
    if (!me || !me.isVerified) {
      throw new Error('Ваша учётная запись ещё не подтверждена');
    }

    const material = this.data.materials.find((m) => m.id === payload.materialId);
    if (!material) throw new Error('Учебное пособие не найдено');

    const isOwner = state.owners.includes(myPubKey);
    const isAdmin = state.admins.includes(myPubKey);
    const isSubjectTeacher =
      me.role === 'TEACHER' && me.assignedSubjectIds.includes(material.subjectId);

    if (!isOwner && !isAdmin && !isSubjectTeacher) {
      throw new Error('Редактировать тесты может только преподаватель этого предмета');
    }

    const now = Date.now();

    if (isAdmin && !isOwner) {
      const prop: TestProposal = {
        id: crypto.randomUUID(),
        materialId: payload.materialId,
        subjectId: material.subjectId,
        proposedByAdminPubKey: myPubKey,
        proposedTitle: payload.title.trim(),
        proposedQuestions: payload.questions,
        status: 'PENDING',
        reviewedByOwnerPubKey: null,
        createdAt: now,
        reviewedAt: null,
      };
      this.data.testProposals.unshift(prop);
      this.appendAuditLog(
        'PROPOSAL_CREATED',
        prop.id,
        `Администратор предложил тест «${prop.proposedTitle}» к пособию «${material.title}»`
      );
      this.saveToDisk(this.data);
      return state;
    }

    const existing = this.data.tests.find((t) => t.materialId === payload.materialId);
    if (existing) {
      existing.title = payload.title.trim();
      existing.questions = payload.questions;
      existing.updatedAt = now;
      this.appendAuditLog('MATERIAL_PUBLISHED', existing.id, `Обновлён тест «${existing.title}»`);
    } else {
      const created: MaterialTest = {
        id: crypto.randomUUID(),
        materialId: payload.materialId,
        subjectId: material.subjectId,
        title: payload.title.trim(),
        questions: payload.questions,
        authorPubKey: myPubKey,
        updatedAt: now,
      };
      this.data.tests.unshift(created);
      this.appendAuditLog('MATERIAL_PUBLISHED', created.id, `Создан тест «${created.title}»`);
    }

    this.saveToDisk(this.data);
    return state;
  }

  public reviewTestProposal(
    proposalId: string,
    decision: 'APPROVED' | 'REJECTED'
  ): GovernanceState {
    const state = this.assertIsOwner();
    const prop = this.data.testProposals.find((p) => p.id === proposalId);
    if (!prop || prop.status !== 'PENDING') {
      throw new Error('Запрос на тест не найден или уже рассмотрен');
    }

    const now = Date.now();
    prop.status = decision;
    prop.reviewedByOwnerPubKey = this.getLocalPubKey();
    prop.reviewedAt = now;

    if (decision === 'APPROVED') {
      const existing = this.data.tests.find((t) => t.materialId === prop.materialId);
      if (existing) {
        existing.title = prop.proposedTitle;
        existing.questions = prop.proposedQuestions;
        existing.updatedAt = now;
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

    this.appendAuditLog(
      'PROPOSAL_REVIEWED',
      prop.id,
      decision === 'APPROVED'
        ? `Владелец одобрил публикацию теста «${prop.proposedTitle}»`
        : `Владелец отклонил тест «${prop.proposedTitle}»`
    );
    this.saveToDisk(this.data);
    return state;
  }

  public recordTestCompletion(testId: string, score: number, total: number): GovernanceState {
    const state = this.getGovernanceState();
    const test = this.data.tests.find((t) => t.id === testId);
    const me = state.users[this.getLocalPubKey()];
    if (test && me) {
      this.appendAuditLog(
        'TEST_COMPLETED',
        test.id,
        `${me.profile.fullName} завершил тест «${test.title}» с результатом ${score} из ${total}`
      );
      this.saveToDisk(this.data);
    }
    return state;
  }

  public exportSyncPayload(): {
    networkId: string;
    users: UserAccount[];
    subjects: Subject[];
    materials: StudyMaterial[];
    proposals: MaterialProposal[];
    tests: MaterialTest[];
    testProposals: TestProposal[];
    attachmentBlobs: Record<string, string>;
    governanceEvents: GovernanceEvent[];
    auditLogs: AuditLogEntry[];
  } | null {
    if (!this.data.networkId) return null;
    const attachmentBlobs: Record<string, string> = {};
    const testImages = [
      ...this.data.tests.flatMap((t) => t.questions.map((q) => q.image).filter((img): img is AttachmentMeta => Boolean(img))),
      ...this.data.testProposals.flatMap((tp) =>
        tp.proposedQuestions.map((q) => q.image).filter((img): img is AttachmentMeta => Boolean(img))
      ),
    ];
    const allAttachments = [
      ...this.data.materials.flatMap((m) => (m.bookPdf ? [m.bookPdf, ...m.attachments] : m.attachments)),
      ...this.data.proposals.flatMap((p) =>
        p.proposedBookPdf ? [p.proposedBookPdf, ...p.proposedAttachments] : p.proposedAttachments
      ),
      ...testImages,
    ];
    for (const att of allAttachments) {
      const b64 = this.exportAttachmentBase64(att);
      if (b64) attachmentBlobs[att.sha256Hash] = b64;
    }

    return {
      networkId: this.data.networkId,
      users: this.data.users,
      subjects: this.data.subjects,
      materials: this.data.materials,
      proposals: this.data.proposals,
      tests: this.data.tests,
      testProposals: this.data.testProposals,
      attachmentBlobs,
      governanceEvents: this.data.governanceEvents,
      auditLogs: this.data.auditLogs,
    };
  }

  public mergeRemoteState(remote: {
    networkId: string;
    users: UserAccount[];
    subjects: Subject[];
    materials?: StudyMaterial[];
    proposals?: MaterialProposal[];
    tests?: MaterialTest[];
    testProposals?: TestProposal[];
    attachmentBlobs?: Record<string, string>;
    governanceEvents: GovernanceEvent[];
    auditLogs: AuditLogEntry[];
  }): boolean {
    if (!this.data.networkId || this.data.networkId !== remote.networkId) {
      return false;
    }

    let changed = false;

    for (const remoteUser of remote.users) {
      const localUser = this.data.users.find((u) => u.pubKey === remoteUser.pubKey);
      if (!localUser) {
        this.data.users.push(remoteUser);
        changed = true;
      } else if (remoteUser.updatedAt > localUser.updatedAt) {
        Object.assign(localUser, remoteUser);
        changed = true;
      }
    }

    const knownSubjects = new Set(this.data.subjects.map((s) => s.id));
    for (const subj of remote.subjects) {
      if (!knownSubjects.has(subj.id)) {
        this.data.subjects.push(subj);
        changed = true;
      }
    }

    for (const remoteMat of remote.materials ?? []) {
      const localMat = this.data.materials.find((m) => m.id === remoteMat.id);
      if (!localMat) {
        this.data.materials.push(remoteMat);
        changed = true;
      } else if (remoteMat.updatedAt > localMat.updatedAt) {
        Object.assign(localMat, remoteMat);
        changed = true;
      }
    }

    for (const remoteProp of remote.proposals ?? []) {
      const localProp = this.data.proposals.find((p) => p.id === remoteProp.id);
      if (!localProp) {
        this.data.proposals.push(remoteProp);
        changed = true;
      } else if (localProp.status === 'PENDING' && remoteProp.status !== 'PENDING') {
        Object.assign(localProp, remoteProp);
        changed = true;
      }
    }

    for (const remoteTest of remote.tests ?? []) {
      const localTest = this.data.tests.find((t) => t.id === remoteTest.id);
      if (!localTest) {
        this.data.tests.push(remoteTest);
        changed = true;
      } else if (remoteTest.updatedAt > localTest.updatedAt) {
        Object.assign(localTest, remoteTest);
        changed = true;
      }
    }

    for (const remoteTestProp of remote.testProposals ?? []) {
      const localTestProp = this.data.testProposals.find((p) => p.id === remoteTestProp.id);
      if (!localTestProp) {
        this.data.testProposals.push(remoteTestProp);
        changed = true;
      } else if (localTestProp.status === 'PENDING' && remoteTestProp.status !== 'PENDING') {
        Object.assign(localTestProp, remoteTestProp);
        changed = true;
      }
    }

    if (remote.attachmentBlobs) {
      const testImgs = [
        ...this.data.tests.flatMap((t) => t.questions.map((q) => q.image).filter((img): img is AttachmentMeta => Boolean(img))),
        ...this.data.testProposals.flatMap((tp) =>
          tp.proposedQuestions.map((q) => q.image).filter((img): img is AttachmentMeta => Boolean(img))
        ),
      ];
      const allAtts = [
        ...this.data.materials.flatMap((m) => (m.bookPdf ? [m.bookPdf, ...m.attachments] : m.attachments)),
        ...this.data.proposals.flatMap((p) =>
          p.proposedBookPdf ? [p.proposedBookPdf, ...p.proposedAttachments] : p.proposedAttachments
        ),
        ...testImgs,
      ];
      for (const att of allAtts) {
        const blob = remote.attachmentBlobs[att.sha256Hash];
        if (blob && !this.getAttachmentDiskPath(att)) {
          this.importAttachmentBase64(att, blob);
          changed = true;
        }
      }
    }

    const knownEvents = new Set(this.data.governanceEvents.map((e) => e.id));
    for (const ev of remote.governanceEvents) {
      if (!knownEvents.has(ev.id)) {
        this.data.governanceEvents.push(ev);
        changed = true;
      }
    }

    const knownLogs = new Set(this.data.auditLogs.map((l) => l.id));
    for (const log of remote.auditLogs) {
      if (!knownLogs.has(log.id)) {
        this.data.auditLogs.push(log);
        changed = true;
      }
    }

    if (changed) {
      this.data.auditLogs.sort((a, b) => b.timestamp - a.timestamp);
      this.saveToDisk(this.data);
    }

    return changed;
  }
}

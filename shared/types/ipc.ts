import { AuditLogEntry } from './audit';
import {
  AttachmentMeta,
  MaterialProposal,
  MaterialTest,
  StudyMaterial,
  Subject,
  TestProposal,
  TestQuestion,
} from './content';
import { GovernanceEvent, SystemRole } from './governance';
import { DeviceTelemetry, UserAccount, UserProfileData } from './user';

export interface PeerInfo {
  pubKey: string;
  address: string;
  port: number;
  connectedAt: number;
  lastSeenAt: number;
  direction: 'INBOUND' | 'OUTBOUND';
}

export interface P2PStatus {
  listenPort: number;
  localAddresses: string[];
  publicEndpoint: string | null;
  peers: PeerInfo[];
  lastSyncAt: number | null;
}

export interface SystemStatus {
  appVersion: string;
  isAuthenticated: boolean;
  hasNetwork: boolean;
  localPubKey: string | null;
  localDevice: DeviceTelemetry;
  connectedPeersCount: number;
}

export interface NetworkSummary {
  networkId: string;
  networkName: string;
  usersCount: number;
  materialsCount: number;
  localRole: SystemRole;
  isActive: boolean;
}

export interface NetworkSnapshot {
  networkId: string;
  networkName: string;
  inviteCode: string;
  localUser: UserAccount | null;
  localRole: SystemRole;
  ownersCount: number;
  maxOwners: number;
  users: UserAccount[];
  subjects: Subject[];
  materials: StudyMaterial[];
  proposals: MaterialProposal[];
  tests: MaterialTest[];
  testProposals: TestProposal[];
  testResults: Record<string, { bestScore: number; total: number }>;
  events: GovernanceEvent[];
  auditLogs: AuditLogEntry[];
  p2pStatus: P2PStatus;
  allNetworks: NetworkSummary[];
}

export interface ElectronAPI {
  getSystemStatus: () => Promise<SystemStatus>;
  loginWithCredentials: (login: string, password: string) => Promise<SystemStatus>;
  registerAccount: (
    login: string,
    password: string,
    profile: UserProfileData
  ) => Promise<SystemStatus>;
  logoutAccount: () => Promise<SystemStatus>;
  attachNetworkByKey: (networkKey: string) => Promise<NetworkSnapshot>;
  createInitialNetwork: (networkName: string) => Promise<NetworkSnapshot>;
  getNetworkSnapshot: () => Promise<NetworkSnapshot | null>;
  verifyAndUpdateUser: (targetPubKey: string, updatedProfile: UserProfileData) => Promise<NetworkSnapshot>;
  setAdminStatus: (targetUserPubKey: string, action: 'GRANT' | 'REVOKE') => Promise<NetworkSnapshot>;
  grantCoOwner: (targetAdminPubKey: string) => Promise<NetworkSnapshot>;
  transferOwnership: (targetAdminPubKey: string) => Promise<NetworkSnapshot>;
  createSubject: (title: string, description: string) => Promise<NetworkSnapshot>;
  assignTeacherSubject: (
    targetUserPubKey: string,
    subjectId: string,
    action: 'ASSIGN' | 'REMOVE'
  ) => Promise<NetworkSnapshot>;
  simulateIncomingUser: (profile: UserProfileData) => Promise<NetworkSnapshot>;
  connectToPeer: (host: string, port: number) => Promise<NetworkSnapshot>;
  spawnSecondInstance: () => Promise<void>;
  pickPdfBook: () => Promise<AttachmentMeta | null>;
  pickAndAttachFiles: () => Promise<AttachmentMeta[]>;
  readAttachmentBase64: (attachment: AttachmentMeta) => Promise<string | null>;
  openAttachment: (attachment: AttachmentMeta) => Promise<void>;
  saveMaterialOrProposal: (payload: {
    materialId: string | null;
    subjectId: string;
    title: string;
    contentMarkdown: string;
    bookPdf: AttachmentMeta | null;
    attachments: AttachmentMeta[];
  }) => Promise<NetworkSnapshot>;
  reviewMaterialProposal: (
    proposalId: string,
    decision: 'APPROVED' | 'REJECTED',
    comment?: string
  ) => Promise<NetworkSnapshot>;
  pickQuestionImage: () => Promise<AttachmentMeta | null>;
  saveTestOrProposal: (payload: {
    materialId: string;
    title: string;
    questions: TestQuestion[];
  }) => Promise<NetworkSnapshot>;
  reviewTestProposal: (
    proposalId: string,
    decision: 'APPROVED' | 'REJECTED'
  ) => Promise<NetworkSnapshot>;
  recordTestCompletion: (
    testId: string,
    score: number,
    total: number
  ) => Promise<NetworkSnapshot>;
  createAdditionalNetwork: (networkName: string) => Promise<NetworkSnapshot>;
  switchActiveNetwork: (networkId: string) => Promise<NetworkSnapshot>;
  deleteMaterial: (materialId: string) => Promise<NetworkSnapshot>;
  deleteTest: (testId: string) => Promise<NetworkSnapshot>;
  deleteSubject: (subjectId: string) => Promise<NetworkSnapshot>;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

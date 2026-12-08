import { AuditLogEntry } from './audit';
import { Subject } from './content';
import { GovernanceEvent, SystemRole } from './governance';
import { UserAccount, UserProfileData } from './user';

export interface SystemStatus {
  appVersion: string;
  isInitialized: boolean;
  localPubKey: string;
  connectedPeersCount: number;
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
  events: GovernanceEvent[];
  auditLogs: AuditLogEntry[];
}

export interface ElectronAPI {
  getSystemStatus: () => Promise<SystemStatus>;
  createNetwork: (networkName: string, profile: UserProfileData) => Promise<NetworkSnapshot>;
  joinNetwork: (inviteCode: string, profile: UserProfileData) => Promise<NetworkSnapshot>;
  getNetworkSnapshot: () => Promise<NetworkSnapshot | null>;

  // Управление анкетами и ролями (Этап 2)
  verifyAndUpdateUser: (targetPubKey: string, updatedProfile: UserProfileData) => Promise<NetworkSnapshot>;
  setAdminStatus: (targetUserPubKey: string, action: 'GRANT' | 'REVOKE') => Promise<NetworkSnapshot>;
  grantCoOwner: (targetAdminPubKey: string) => Promise<NetworkSnapshot>;
  transferOwnership: (targetAdminPubKey: string) => Promise<NetworkSnapshot>;

  // Предметы и преподаватели (Этап 2)
  createSubject: (title: string, description: string) => Promise<NetworkSnapshot>;
  assignTeacherSubject: (
    targetUserPubKey: string,
    subjectId: string,
    action: 'ASSIGN' | 'REMOVE'
  ) => Promise<NetworkSnapshot>;

  // Демо-генератор нового участника для отладки без P2P
  simulateIncomingUser: (profile: UserProfileData) => Promise<NetworkSnapshot>;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

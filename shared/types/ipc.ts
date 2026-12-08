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
  events: GovernanceEvent[];
}

export interface ElectronAPI {
  getSystemStatus: () => Promise<SystemStatus>;
  createNetwork: (networkName: string, profile: UserProfileData) => Promise<NetworkSnapshot>;
  joinNetwork: (inviteCode: string, profile: UserProfileData) => Promise<NetworkSnapshot>;
  getNetworkSnapshot: () => Promise<NetworkSnapshot | null>;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

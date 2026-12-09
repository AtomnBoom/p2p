import { SystemRole } from './governance';

export interface DeviceTelemetry {
  deviceId: string;
  hwidUuid: string;
  productId: string;
  hostname: string;
  osUser: string;
  osEdition: string;
  osDisplayVersion: string;
  osBuild: string;
  osInstallDate: string;
  arch: string;
  motherboard: string;
  biosSerial: string;
  gpuModel: string;
  disksInfo: string;
  cpuModel: string;
  cpuCores: number;
  cpuSpeedMhz: number;
  totalRamGb: number;
  freeRamGb: number;
  uptimeHours: number;
  timezone: string;
  macAddress: string;
  networkAdapters: string[];
  localIp: string;
  publicIp: string;
  lastLoginAt: number;
}

export interface LoginSessionRecord {
  id: string;
  deviceId: string;
  hostname: string;
  platform: string;
  cpuModel: string;
  totalRamGb: number;
  localIp: string;
  publicIp: string;
  startedAt: number;
  endedAt: number | null;
}

export interface UserProfileData {
  fullName: string;
  groupOrDepartment: string;
  rankOrPosition: string;
  additionalInfo?: string;
}

export interface UserAccount {
  pubKey: string;
  login: string;
  passwordSalt: string;
  passwordHash: string;
  encryptedPrivateKey: string;
  role: SystemRole;
  profile: UserProfileData;
  devices: DeviceTelemetry[];
  loginHistory?: LoginSessionRecord[];
  isVerified: boolean;
  verifiedByPubKey: string | null;
  assignedSubjectIds: string[];
  createdAt: number;
  updatedAt: number;
}

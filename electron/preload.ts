import { contextBridge, ipcRenderer } from 'electron';
import { ElectronAPI } from '../shared/types/ipc';
import { UserProfileData } from '../shared/types/user';

const api: ElectronAPI = {
  getSystemStatus: () => ipcRenderer.invoke('system:get-status'),
  createNetwork: (networkName: string, profile: UserProfileData) =>
    ipcRenderer.invoke('network:create', networkName, profile),
  joinNetwork: (inviteCode: string, profile: UserProfileData) =>
    ipcRenderer.invoke('network:join', inviteCode, profile),
  getNetworkSnapshot: () => ipcRenderer.invoke('network:get-snapshot'),
  verifyAndUpdateUser: (targetPubKey: string, updatedProfile: UserProfileData) =>
    ipcRenderer.invoke('users:verify-update', targetPubKey, updatedProfile),
  setAdminStatus: (targetUserPubKey: string, action: 'GRANT' | 'REVOKE') =>
    ipcRenderer.invoke('governance:set-admin', targetUserPubKey, action),
  grantCoOwner: (targetAdminPubKey: string) =>
    ipcRenderer.invoke('governance:grant-co-owner', targetAdminPubKey),
  transferOwnership: (targetAdminPubKey: string) =>
    ipcRenderer.invoke('governance:transfer-ownership', targetAdminPubKey),
  createSubject: (title: string, description: string) =>
    ipcRenderer.invoke('subjects:create', title, description),
  assignTeacherSubject: (
    targetUserPubKey: string,
    subjectId: string,
    action: 'ASSIGN' | 'REMOVE'
  ) => ipcRenderer.invoke('governance:assign-teacher', targetUserPubKey, subjectId, action),
  simulateIncomingUser: (profile: UserProfileData) =>
    ipcRenderer.invoke('debug:simulate-user', profile),
};

contextBridge.exposeInMainWorld('electronAPI', api);

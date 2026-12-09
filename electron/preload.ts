import { contextBridge, ipcRenderer } from 'electron';
import { AttachmentMeta } from '../shared/types/content';
import { ElectronAPI } from '../shared/types/ipc';
import { UserProfileData } from '../shared/types/user';

const api: ElectronAPI = {
  getSystemStatus: () => ipcRenderer.invoke('system:get-status'),
  loginWithCredentials: (login: string, password: string) =>
    ipcRenderer.invoke('auth:login', login, password),
  registerAccount: (login: string, password: string, profile: UserProfileData) =>
    ipcRenderer.invoke('auth:register', login, password, profile),
  logoutAccount: () => ipcRenderer.invoke('auth:logout'),
  attachNetworkByKey: (networkKey: string) =>
    ipcRenderer.invoke('network:attach-key', networkKey),
  createInitialNetwork: (networkName: string) =>
    ipcRenderer.invoke('network:create-initial', networkName),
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
  connectToPeer: (host: string, port: number) =>
    ipcRenderer.invoke('p2p:connect-peer', host, port),
  spawnSecondInstance: () => ipcRenderer.invoke('debug:spawn-instance'),
  pickPdfBook: () => ipcRenderer.invoke('materials:pick-pdf-book'),
  pickAndAttachFiles: () => ipcRenderer.invoke('materials:pick-files'),
  readAttachmentBase64: (attachment: AttachmentMeta) =>
    ipcRenderer.invoke('materials:read-base64', attachment),
  openAttachment: (attachment: AttachmentMeta) =>
    ipcRenderer.invoke('materials:open-attachment', attachment),
  saveMaterialOrProposal: (payload) =>
    ipcRenderer.invoke('materials:save-or-propose', payload),
  reviewMaterialProposal: (proposalId, decision, comment) =>
    ipcRenderer.invoke('materials:review-proposal', proposalId, decision, comment),
  pickQuestionImage: () => ipcRenderer.invoke('tests:pick-image'),
  saveTestOrProposal: (payload) =>
    ipcRenderer.invoke('tests:save-or-propose', payload),
  reviewTestProposal: (proposalId, decision) =>
    ipcRenderer.invoke('tests:review-proposal', proposalId, decision),
  recordTestCompletion: (testId, score, total) =>
    ipcRenderer.invoke('tests:record-completion', testId, score, total),
  createAdditionalNetwork: (networkName) =>
    ipcRenderer.invoke('network:create-additional', networkName),
  switchActiveNetwork: (networkId) =>
    ipcRenderer.invoke('network:switch-active', networkId),
  deleteMaterial: (materialId) =>
    ipcRenderer.invoke('materials:delete', materialId),
  deleteTest: (testId) =>
    ipcRenderer.invoke('tests:delete', testId),
  deleteSubject: (subjectId) =>
    ipcRenderer.invoke('subjects:delete', subjectId),
};

contextBridge.exposeInMainWorld('electronAPI', api);

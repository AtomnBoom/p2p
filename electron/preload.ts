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
};

contextBridge.exposeInMainWorld('electronAPI', api);

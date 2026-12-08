import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'path';
import { NetworkSnapshot, SystemStatus } from '../shared/types/ipc';
import { UserProfileData } from '../shared/types/user';
import { MAX_OWNERS } from '../shared/types/governance';
import { LocalStateStore } from './storage/localStateStore';
import { GovernanceState } from './core/governanceEngine';

let mainWindow: BrowserWindow | null = null;
let stateStore: LocalStateStore | null = null;

function buildSnapshot(store: LocalStateStore, govState: GovernanceState): NetworkSnapshot {
  const localPubKey = store.getLocalPubKey();
  const localUser = govState.users[localPubKey] ?? null;

  return {
    networkId: govState.networkId,
    networkName: govState.networkName,
    inviteCode: store.getInviteCode(),
    localUser,
    localRole: localUser ? localUser.role : 'PENDING',
    ownersCount: govState.owners.length,
    maxOwners: MAX_OWNERS,
    users: Object.values(govState.users),
    events: govState.appliedEvents,
  };
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadURL('http://127.0.0.1:5173');
}

ipcMain.handle('system:get-status', async (): Promise<SystemStatus> => {
  if (!stateStore) {
    stateStore = new LocalStateStore();
  }
  return {
    appVersion: app.getVersion(),
    isInitialized: stateStore.isNetworkInitialized(),
    localPubKey: stateStore.getLocalPubKey(),
    connectedPeersCount: 0,
  };
});

ipcMain.handle(
  'network:create',
  async (_event, networkName: string, profile: UserProfileData): Promise<NetworkSnapshot> => {
    if (!stateStore) stateStore = new LocalStateStore();
    const govState = stateStore.createNewNetwork(networkName, profile);
    return buildSnapshot(stateStore, govState);
  }
);

ipcMain.handle(
  'network:join',
  async (_event, inviteCode: string, profile: UserProfileData): Promise<NetworkSnapshot> => {
    if (!stateStore) stateStore = new LocalStateStore();
    const govState = stateStore.joinNetworkByInvite(inviteCode, profile);
    return buildSnapshot(stateStore, govState);
  }
);

ipcMain.handle('network:get-snapshot', async (): Promise<NetworkSnapshot | null> => {
  if (!stateStore) stateStore = new LocalStateStore();
  if (!stateStore.isNetworkInitialized()) return null;
  return buildSnapshot(stateStore, stateStore.getGovernanceState());
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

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
    subjects: store.getSubjects(),
    events: govState.appliedEvents,
    auditLogs: store.getAuditLogs(),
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

ipcMain.handle(
  'users:verify-update',
  async (_event, targetPubKey: string, updatedProfile: UserProfileData): Promise<NetworkSnapshot> => {
    if (!stateStore) stateStore = new LocalStateStore();
    return buildSnapshot(stateStore, stateStore.verifyAndUpdateUser(targetPubKey, updatedProfile));
  }
);

ipcMain.handle(
  'governance:set-admin',
  async (_event, targetUserPubKey: string, action: 'GRANT' | 'REVOKE'): Promise<NetworkSnapshot> => {
    if (!stateStore) stateStore = new LocalStateStore();
    return buildSnapshot(stateStore, stateStore.setAdminStatus(targetUserPubKey, action));
  }
);

ipcMain.handle(
  'governance:grant-co-owner',
  async (_event, targetAdminPubKey: string): Promise<NetworkSnapshot> => {
    if (!stateStore) stateStore = new LocalStateStore();
    return buildSnapshot(stateStore, stateStore.grantCoOwner(targetAdminPubKey));
  }
);

ipcMain.handle(
  'governance:transfer-ownership',
  async (_event, targetAdminPubKey: string): Promise<NetworkSnapshot> => {
    if (!stateStore) stateStore = new LocalStateStore();
    return buildSnapshot(stateStore, stateStore.transferOwnership(targetAdminPubKey));
  }
);

ipcMain.handle(
  'subjects:create',
  async (_event, title: string, description: string): Promise<NetworkSnapshot> => {
    if (!stateStore) stateStore = new LocalStateStore();
    return buildSnapshot(stateStore, stateStore.createSubject(title, description));
  }
);

ipcMain.handle(
  'governance:assign-teacher',
  async (
    _event,
    targetUserPubKey: string,
    subjectId: string,
    action: 'ASSIGN' | 'REMOVE'
  ): Promise<NetworkSnapshot> => {
    if (!stateStore) stateStore = new LocalStateStore();
    return buildSnapshot(
      stateStore,
      stateStore.assignTeacherSubject(targetUserPubKey, subjectId, action)
    );
  }
);

ipcMain.handle(
  'debug:simulate-user',
  async (_event, profile: UserProfileData): Promise<NetworkSnapshot> => {
    if (!stateStore) stateStore = new LocalStateStore();
    return buildSnapshot(stateStore, stateStore.simulateIncomingUser(profile));
  }
);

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

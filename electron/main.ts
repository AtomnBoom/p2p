import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { AttachmentMeta, TestQuestion } from '../shared/types/content';
import { NetworkSnapshot, SystemStatus } from '../shared/types/ipc';
import { UserProfileData } from '../shared/types/user';
import { MAX_OWNERS } from '../shared/types/governance';
import { LocalStateStore } from './storage/localStateStore';
import { GovernanceState } from './core/governanceEngine';
import { P2PNode } from './p2p/p2pNode';

const customProfileArg = process.argv.find((arg) => arg.startsWith('--profile-dir='));
if (customProfileArg) {
  const dirName = customProfileArg.split('=')[1];
  if (dirName) {
    app.setPath('userData', path.join(app.getPath('appData'), dirName));
  }
}

let mainWindow: BrowserWindow | null = null;
let stateStore: LocalStateStore | null = null;
let p2pNode: P2PNode | null = null;

function ensureCore(): { store: LocalStateStore; p2p: P2PNode } {
  if (!stateStore) {
    stateStore = new LocalStateStore();
  }
  if (!p2pNode) {
    p2pNode = new P2PNode(stateStore, () => {
      if (mainWindow && !mainWindow.isDestroyed() && stateStore?.isNetworkInitialized()) {
        mainWindow.webContents.send(
          'network:updated',
          buildSnapshot(stateStore, stateStore.getGovernanceState())
        );
      }
    });
    p2pNode.start();
  }
  return { store: stateStore, p2p: p2pNode };
}

function buildSnapshot(store: LocalStateStore, govState: GovernanceState): NetworkSnapshot {
  const { p2p } = ensureCore();
  const localPubKey = store.getLocalPubKey();
  const localUser = govState.users[localPubKey] ?? null;

  return {
    networkId: govState.networkId,
    networkName: govState.networkName,
    inviteCode: store.getInviteCode(p2p.getShareableEndpoints()),
    localUser,
    localRole: localUser ? localUser.role : 'PENDING',
    ownersCount: govState.owners.length,
    maxOwners: MAX_OWNERS,
    users: Object.values(govState.users),
    subjects: store.getSubjects(),
    materials: store.getMaterials(),
    proposals: store.getProposals(),
    tests: store.getTests(),
    testProposals: store.getTestProposals(),
    testResults: store.getTestResults(),
    events: govState.appliedEvents,
    auditLogs: store.getAuditLogs(),
    p2pStatus: p2p.getStatus(),
    allNetworks: store.getAllNetworksSummary(),
  };
}

function createWindow(): void {
  const baseBuildDir = app.isPackaged
    ? path.join(process.resourcesPath, 'app', 'build')
    : path.join(__dirname, '../../build');
  const icoFile = path.join(baseBuildDir, 'icon.ico');
  const pngFile = path.join(baseBuildDir, 'icon.png');
  const iconPath = fs.existsSync(icoFile) ? icoFile : pngFile;

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 980,
    minHeight: 660,
    title: 'Децентрализованная образовательная P2P-платформа',
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (app.isPackaged) {
    void mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  } else {
    void mainWindow.loadURL('http://127.0.0.1:5173');
  }
}
function getCurrentSystemStatus(): SystemStatus {
  const { store, p2p } = ensureCore();
  return {
    appVersion: app.getVersion(),
    isAuthenticated: store.isAuthenticated(),
    hasNetwork: store.isNetworkInitialized(),
    localPubKey: store.isAuthenticated() ? store.getLocalPubKey() : null,
    localDevice: store.getLocalDevice(),
    connectedPeersCount: p2p.getStatus().peers.length,
  };
}

ipcMain.handle('system:get-status', async (): Promise<SystemStatus> => {
  return getCurrentSystemStatus();
});

ipcMain.handle(
  'auth:login',
  async (_event, login: string, password: string): Promise<SystemStatus> => {
    const { store } = ensureCore();
    store.loginWithCredentials(login, password);
    return getCurrentSystemStatus();
  }
);

ipcMain.handle(
  'auth:register',
  async (
    _event,
    login: string,
    password: string,
    profile: UserProfileData
  ): Promise<SystemStatus> => {
    const { store, p2p } = ensureCore();
    store.registerAccount(login, password, profile);
    p2p.broadcastState();
    return getCurrentSystemStatus();
  }
);

ipcMain.handle('auth:logout', async (): Promise<SystemStatus> => {
  const { store } = ensureCore();
  store.logoutAccount();
  return getCurrentSystemStatus();
});

ipcMain.handle(
  'network:attach-key',
  async (_event, networkKey: string): Promise<NetworkSnapshot> => {
    const { store, p2p } = ensureCore();
    const govState = store.attachNetworkByKey(networkKey);
    for (const ep of store.getBootstrapEndpoints()) {
      const [h, p] = ep.split(':');
      if (h && Number(p)) p2p.connectToPeer(h, Number(p));
    }
    p2p.broadcastState();
    return buildSnapshot(store, govState);
  }
);

ipcMain.handle(
  'network:create-initial',
  async (_event, networkName: string): Promise<NetworkSnapshot> => {
    const { store, p2p } = ensureCore();
    const govState = store.createInitialNetwork(networkName);
    p2p.broadcastState();
    return buildSnapshot(store, govState);
  }
);

ipcMain.handle('network:get-snapshot', async (): Promise<NetworkSnapshot | null> => {
  const { store } = ensureCore();
  if (!store.isNetworkInitialized()) return null;
  return buildSnapshot(store, store.getGovernanceState());
});

ipcMain.handle(
  'users:verify-update',
  async (_event, targetPubKey: string, updatedProfile: UserProfileData): Promise<NetworkSnapshot> => {
    const { store, p2p } = ensureCore();
    const govState = store.verifyAndUpdateUser(targetPubKey, updatedProfile);
    p2p.broadcastState();
    return buildSnapshot(store, govState);
  }
);

ipcMain.handle(
  'governance:set-admin',
  async (_event, targetUserPubKey: string, action: 'GRANT' | 'REVOKE'): Promise<NetworkSnapshot> => {
    const { store, p2p } = ensureCore();
    const govState = store.setAdminStatus(targetUserPubKey, action);
    p2p.broadcastState();
    return buildSnapshot(store, govState);
  }
);

ipcMain.handle(
  'governance:grant-co-owner',
  async (_event, targetAdminPubKey: string): Promise<NetworkSnapshot> => {
    const { store, p2p } = ensureCore();
    const govState = store.grantCoOwner(targetAdminPubKey);
    p2p.broadcastState();
    return buildSnapshot(store, govState);
  }
);

ipcMain.handle(
  'governance:transfer-ownership',
  async (_event, targetAdminPubKey: string): Promise<NetworkSnapshot> => {
    const { store, p2p } = ensureCore();
    const govState = store.transferOwnership(targetAdminPubKey);
    p2p.broadcastState();
    return buildSnapshot(store, govState);
  }
);

ipcMain.handle(
  'subjects:create',
  async (_event, title: string, description: string): Promise<NetworkSnapshot> => {
    const { store, p2p } = ensureCore();
    const govState = store.createSubject(title, description);
    p2p.broadcastState();
    return buildSnapshot(store, govState);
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
    const { store, p2p } = ensureCore();
    const govState = store.assignTeacherSubject(targetUserPubKey, subjectId, action);
    p2p.broadcastState();
    return buildSnapshot(store, govState);
  }
);

ipcMain.handle(
  'debug:simulate-user',
  async (_event, profile: UserProfileData): Promise<NetworkSnapshot> => {
    if (app.isPackaged) {
      throw new Error('Отладочные функции отключены в релизной сборке');
    }
    const { store, p2p } = ensureCore();
    const govState = store.simulateIncomingUser(profile);
    p2p.broadcastState();
    return buildSnapshot(store, govState);
  }
);

ipcMain.handle(
  'p2p:connect-peer',
  async (_event, host: string, port: number): Promise<NetworkSnapshot> => {
    const { store, p2p } = ensureCore();
    p2p.connectToPeer(host, port);
    return buildSnapshot(store, store.getGovernanceState());
  }
);

ipcMain.handle('debug:spawn-instance', async (): Promise<void> => {
  if (app.isPackaged) return;
  const profileName = `p2p-edu-peer-${Date.now()}`;
  const appPath = app.getAppPath();
  const child = spawn(process.execPath, [appPath, `--profile-dir=${profileName}`], {
    cwd: appPath,
    env: { ...process.env },
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
});

ipcMain.handle('materials:pick-pdf-book', async (): Promise<AttachmentMeta | null> => {
  const { store } = ensureCore();
  const options: Electron.OpenDialogOptions = {
    title: 'Выберите PDF-файл электронной книги',
    filters: [
      { name: 'PDF книги (*.pdf)', extensions: ['pdf'] },
      { name: 'Все файлы (*.*)', extensions: ['*'] },
    ],
    properties: ['openFile'],
  };
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);
  const filePath = result.filePaths[0];
  if (result.canceled || !filePath) return null;
  return store.storeAttachmentFile(filePath);
});

ipcMain.handle(
  'materials:read-base64',
  async (_event, attachment: AttachmentMeta): Promise<string | null> => {
    const { store } = ensureCore();
    return store.exportAttachmentBase64(attachment);
  }
);

ipcMain.handle('materials:pick-files', async (): Promise<AttachmentMeta[]> => {
  const { store } = ensureCore();
  const options: Electron.OpenDialogOptions = {
    title: 'Выберите доп. материалы (примеры задач, фото, Word, PDF, TXT)',
    filters: [
      {
        name: 'Учебные материалы (PDF, Word, Фото, TXT)',
        extensions: ['pdf', 'doc', 'docx', 'txt', 'rtf', 'png', 'jpg', 'jpeg', 'webp', 'xlsx', 'zip'],
      },
      { name: 'Все файлы (*.*)', extensions: ['*'] },
    ],
    properties: ['openFile', 'multiSelections'],
  };
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);
  if (result.canceled) return [];
  return result.filePaths.map((fp) => store.storeAttachmentFile(fp));
});

ipcMain.handle('materials:open-attachment', async (_event, attachment: AttachmentMeta): Promise<void> => {
  const { store } = ensureCore();
  const diskPath = store.getAttachmentDiskPath(attachment);
  if (!diskPath) {
    throw new Error('Файл ещё не синхронизирован с узлами сети');
  }
  await shell.openPath(diskPath);
});

ipcMain.handle(
  'materials:save-or-propose',
  async (
    _event,
    payload: {
      materialId: string | null;
      subjectId: string;
      title: string;
      contentMarkdown: string;
      bookPdf: AttachmentMeta | null;
      attachments: AttachmentMeta[];
    }
  ): Promise<NetworkSnapshot> => {
    const { store, p2p } = ensureCore();
    const govState = store.saveMaterialOrProposal(payload);
    p2p.broadcastState();
    return buildSnapshot(store, govState);
  }
);

ipcMain.handle(
  'materials:review-proposal',
  async (
    _event,
    proposalId: string,
    decision: 'APPROVED' | 'REJECTED',
    comment?: string
  ): Promise<NetworkSnapshot> => {
    const { store, p2p } = ensureCore();
    const govState = store.reviewMaterialProposal(proposalId, decision, comment);
    p2p.broadcastState();
    return buildSnapshot(store, govState);
  }
);

ipcMain.handle('tests:pick-image', async (): Promise<AttachmentMeta | null> => {
  const { store } = ensureCore();
  const options: Electron.OpenDialogOptions = {
    title: 'Выберите изображение или график к вопросу',
    filters: [
      { name: 'Изображения (*.png, *.jpg, *.webp, *.gif)', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
    ],
    properties: ['openFile'],
  };
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);
  const filePath = result.filePaths.at(0);
  if (result.canceled || !filePath) return null;
  return store.storeAttachmentFile(filePath);
});

ipcMain.handle(
  'tests:save-or-propose',
  async (
    _event,
    payload: { materialId: string; title: string; questions: TestQuestion[] }
  ): Promise<NetworkSnapshot> => {
    const { store, p2p } = ensureCore();
    const govState = store.saveTestOrProposal(payload);
    p2p.broadcastState();
    return buildSnapshot(store, govState);
  }
);

ipcMain.handle(
  'tests:review-proposal',
  async (
    _event,
    proposalId: string,
    decision: 'APPROVED' | 'REJECTED'
  ): Promise<NetworkSnapshot> => {
    const { store, p2p } = ensureCore();
    const govState = store.reviewTestProposal(proposalId, decision);
    p2p.broadcastState();
    return buildSnapshot(store, govState);
  }
);

ipcMain.handle(
  'tests:record-completion',
  async (_event, testId: string, score: number, total: number): Promise<NetworkSnapshot> => {
    const { store, p2p } = ensureCore();
    const govState = store.recordTestCompletion(testId, score, total);
    p2p.broadcastState();
    return buildSnapshot(store, govState);
  }
);

ipcMain.handle(
  'network:create-additional',
  async (_event, networkName: string): Promise<NetworkSnapshot> => {
    const { store, p2p } = ensureCore();
    const govState = store.createAdditionalNetwork(networkName);
    p2p.broadcastState();
    return buildSnapshot(store, govState);
  }
);

ipcMain.handle(
  'network:switch-active',
  async (_event, networkId: string): Promise<NetworkSnapshot> => {
    const { store, p2p } = ensureCore();
    const govState = store.switchActiveNetwork(networkId);
    for (const ep of store.getBootstrapEndpoints()) {
      const [h, p] = ep.split(':');
      if (h && Number(p)) p2p.connectToPeer(h, Number(p));
    }
    p2p.broadcastState();
    return buildSnapshot(store, govState);
  }
);

ipcMain.handle('materials:delete', async (_event, materialId: string): Promise<NetworkSnapshot> => {
  const { store, p2p } = ensureCore();
  const govState = store.deleteMaterial(materialId);
  p2p.broadcastState();
  return buildSnapshot(store, govState);
});

ipcMain.handle('tests:delete', async (_event, testId: string): Promise<NetworkSnapshot> => {
  const { store, p2p } = ensureCore();
  const govState = store.deleteTest(testId);
  p2p.broadcastState();
  return buildSnapshot(store, govState);
});

ipcMain.handle('subjects:delete', async (_event, subjectId: string): Promise<NetworkSnapshot> => {
  const { store, p2p } = ensureCore();
  const govState = store.deleteSubject(subjectId);
  p2p.broadcastState();
  return buildSnapshot(store, govState);
});

app.whenReady().then(() => {
  ensureCore();
  createWindow();
});

app.on('before-quit', () => {
  if (stateStore && stateStore.isAuthenticated()) {
    stateStore.logoutAccount(true);
    p2pNode?.broadcastState();
  }
});

app.on('window-all-closed', () => {
  p2pNode?.stop();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

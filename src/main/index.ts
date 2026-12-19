import 'dotenv/config';
import { existsSync } from 'fs';
import { app, BrowserWindow, shell } from 'electron';
import { join } from 'path';
import { AuthIpcController } from './ipc/auth-ipc';
import { StorageIpcController } from './ipc/storage-ipc';
import { DownloadIpcController } from './ipc/download-ipc';
import { UploadIpcController } from './ipc/upload-ipc';
import { AppIpcController } from './ipc/app-ipc';
import { GoogleAuthClient } from './core/google-client';
import { TokenStorage } from './core/token-storage';
import { DownloadSettingsStorage } from './core/download-settings-storage';
import { DownloadQueueManager } from './core/download-queue-manager';
import { UploadQueueManager } from './core/upload-queue-manager';
import { TransferQueueCoordinator } from './core/transfer-queue-coordinator';

let mainWindow: BrowserWindow | null = null;
let downloadController: DownloadIpcController | null = null;
let uploadController: UploadIpcController | null = null;
let appController: AppIpcController | null = null;

function getAppIcon(): string | undefined {
  const iconName = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  const devIcon = join(__dirname, '../../resources', iconName);
  if (existsSync(devIcon)) return devIcon;
  const prodIcon = join(process.resourcesPath, iconName);
  if (existsSync(prodIcon)) return prodIcon;
  const fallbackPng = join(__dirname, '../../resources/icon.png');
  if (existsSync(fallbackPng)) return fallbackPng;
  return undefined;
}

function createWindow(): void {
  const appIcon = getAppIcon();
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 760,
    minWidth: 720,
    minHeight: 500,
    show: false,
    autoHideMenuBar: true,
    ...(appIcon ? { icon: appIcon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url);
    return { action: 'deny' };
  });

  // Load renderer
  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }

  downloadController?.setMainWindow(mainWindow);
  uploadController?.setMainWindow(mainWindow);
  appController?.setMainWindow(mainWindow);
}

app.whenReady().then(() => {
  // Share a single GoogleAuthClient instance across all IPC controllers for in-memory OAuth token reuse (FR-13)
  const sharedTokenStorage = new TokenStorage();
  const sharedGoogleClient = new GoogleAuthClient();
  const sharedDownloadSettings = new DownloadSettingsStorage();
  const sharedTransferCoordinator = new TransferQueueCoordinator();
  const sharedDownloadQueue = new DownloadQueueManager(
    sharedDownloadSettings,
    sharedTokenStorage,
    sharedGoogleClient,
    Date.now,
    sharedTransferCoordinator
  );
  const sharedUploadQueue = new UploadQueueManager(
    sharedTokenStorage,
    sharedGoogleClient,
    Date.now,
    sharedTransferCoordinator
  );

  // Register IPC controllers
  const authController = new AuthIpcController(
    sharedTokenStorage,
    sharedGoogleClient,
    undefined,
    () => sharedDownloadQueue.cancelAllAndClear()
  );
  authController.register();

  const storageController = new StorageIpcController(sharedTokenStorage, sharedGoogleClient);
  storageController.register();

  downloadController = new DownloadIpcController(sharedDownloadQueue, sharedDownloadSettings);
  downloadController.register();

  uploadController = new UploadIpcController(sharedUploadQueue);
  uploadController.register();

  appController = new AppIpcController(sharedDownloadQueue);
  appController.register();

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

import { app, BrowserWindow, dialog } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let nextServerProcess = null;
let mainWindow = null;

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3000;
      srv.close(() => resolve(port));
    });
  });
}

function waitForServer(url, timeoutMs = 60000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - started > timeoutMs) {
          reject(new Error('Timed out waiting for the NEXUS Sentinel local server.'));
          return;
        }
        setTimeout(check, 250);
      });
    };
    check();
  });
}

function resolveStandaloneServer() {
  const packagedPath = path.join(process.resourcesPath, 'app.asar.unpacked', 'standalone', 'server.js');
  if (fs.existsSync(packagedPath)) return packagedPath;

  const appPath = path.join(__dirname, 'standalone', 'server.js');
  if (fs.existsSync(appPath)) return appPath;

  const parentStandalone = path.resolve(__dirname, '..', '.next', 'standalone', 'server.js');
  if (fs.existsSync(parentStandalone)) return parentStandalone;

  return null;
}

async function startEmbeddedNextServer(port) {
  const serverEntry = resolveStandaloneServer();
  if (!serverEntry) {
    throw new Error(
      'Standalone Next.js server bundle not found. Build the repository root first, then run the desktop packaging command.'
    );
  }

  const serverDir = path.dirname(serverEntry);
  nextServerProcess = spawn(process.execPath, [serverEntry], {
    cwd: serverDir,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PORT: String(port),
      HOSTNAME: '127.0.0.1',
      NODE_ENV: 'production',
    },
    stdio: 'ignore',
    windowsHide: true,
  });

  const targetUrl = `http://127.0.0.1:${port}`;
  await waitForServer(targetUrl);
  return targetUrl;
}

function createWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    title: 'NEXUS Sentinel — Intelligence Analysis Workstation',
    backgroundColor: '#04070B',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadURL(url);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  try {
    const port = await findFreePort();
    const url = await startEmbeddedNextServer(port);
    createWindow(url);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    dialog.showErrorBox('NEXUS Sentinel Startup Error', msg);
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (nextServerProcess && !nextServerProcess.killed) {
    nextServerProcess.kill();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (nextServerProcess && !nextServerProcess.killed) {
    nextServerProcess.kill();
  }
});

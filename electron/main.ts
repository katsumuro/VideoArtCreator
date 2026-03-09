import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { execFile, spawn, ChildProcess } from 'child_process';
import * as http from 'http';

let mainWindow: BrowserWindow | null = null;
let pythonProcess: ChildProcess | null = null;
const PYTHON_PORT = 5050;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#F8F9FA',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false, // allow loading local files
    },
    title: '映像アート制作',
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  mainWindow.webContents.on('did-fail-load', (_e, errCode, errDesc, url) => {
    console.error('[main] did-fail-load', errCode, errDesc, url);
  });

  mainWindow.webContents.on('console-message', (_e, level, msg) => {
    if (level >= 2) console.error(`[renderer:${level}] ${msg.substring(0, 200)}`);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function startPythonBackend(): void {
  const pythonExecutables = [
    '/opt/anaconda3/bin/python3',
    '/opt/homebrew/bin/python3',
    'python3',
    'python',
  ];

  const scriptPath = path.join(app.getAppPath(), 'python', 'backend.py');
  if (!fs.existsSync(scriptPath)) return;

  for (const pyExe of pythonExecutables) {
    try {
      pythonProcess = spawn(pyExe, [scriptPath, '--port', String(PYTHON_PORT)], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      pythonProcess.stdout?.on('data', (data) => {
        console.log('[Python]', data.toString().trim());
      });
      pythonProcess.stderr?.on('data', (data) => {
        console.error('[Python err]', data.toString().trim());
      });
      pythonProcess.on('error', () => {});
      console.log(`Python backend started with ${pyExe}`);
      break;
    } catch {
      continue;
    }
  }
}

app.whenReady().then(() => {
  startPythonBackend();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  pythonProcess?.kill();
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  pythonProcess?.kill();
});

// ─── IPC handlers ─────────────────────────────────────────────────────────────

ipcMain.handle('dialog:openFiles', async (_event, filters: Electron.FileFilter[]) => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile', 'multiSelections'],
    filters,
  });
  return result.filePaths;
});

ipcMain.handle('dialog:saveFile', async (_event, filters: Electron.FileFilter[], defaultName: string) => {
  const result = await dialog.showSaveDialog({
    defaultPath: defaultName,
    filters,
  });
  return result.filePath ?? null;
});

ipcMain.handle('file:read', async (_event, filePath: string) => {
  try {
    const data = fs.readFileSync(filePath);
    return { ok: true, data: data.toString('base64'), mime: getMime(filePath) };
  } catch (e: unknown) {
    return { ok: false, error: String(e) };
  }
});

ipcMain.handle('file:write', async (_event, filePath: string, content: string) => {
  try {
    fs.writeFileSync(filePath, Buffer.from(content, 'base64'));
    return { ok: true };
  } catch (e: unknown) {
    return { ok: false, error: String(e) };
  }
});

ipcMain.handle('file:writeText', async (_event, filePath: string, text: string) => {
  try {
    fs.writeFileSync(filePath, text, 'utf-8');
    return { ok: true };
  } catch (e: unknown) {
    return { ok: false, error: String(e) };
  }
});

ipcMain.handle('file:readText', async (_event, filePath: string) => {
  try {
    const text = fs.readFileSync(filePath, 'utf-8');
    return { ok: true, text };
  } catch (e: unknown) {
    return { ok: false, error: String(e) };
  }
});

ipcMain.handle('ffmpeg:export', async (_event, frames: string[], outputPath: string, fps: number) => {
  return new Promise((resolve) => {
    // Write frames to temp dir
    const tmpDir = path.join(app.getPath('temp'), 'vac_export_' + Date.now());
    fs.mkdirSync(tmpDir, { recursive: true });

    frames.forEach((b64, i) => {
      const buf = Buffer.from(b64.replace(/^data:image\/png;base64,/, ''), 'base64');
      fs.writeFileSync(path.join(tmpDir, `frame${String(i).padStart(6, '0')}.png`), buf);
    });

    const ffmpegPath = '/opt/homebrew/bin/ffmpeg';
    const args = [
      '-y',
      '-framerate', String(fps),
      '-i', path.join(tmpDir, 'frame%06d.png'),
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-crf', '18',
      outputPath,
    ];

    execFile(ffmpegPath, args, (err) => {
      // Cleanup temp
      try { fs.rmSync(tmpDir, { recursive: true }); } catch {}
      if (err) resolve({ ok: false, error: err.message });
      else resolve({ ok: true });
    });
  });
});

ipcMain.handle('python:segment', async (_event, base64Image: string) => {
  return new Promise((resolve) => {
    const postData = JSON.stringify({ image: base64Image });
    const options = {
      hostname: '127.0.0.1',
      port: PYTHON_PORT,
      path: '/segment',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData) },
    };
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try { resolve({ ok: true, result: JSON.parse(body) }); }
        catch { resolve({ ok: false, error: 'parse error' }); }
      });
    });
    req.on('error', (e) => resolve({ ok: false, error: e.message }));
    req.setTimeout(30000, () => { req.destroy(); resolve({ ok: false, error: 'timeout' }); });
    req.write(postData);
    req.end();
  });
});

ipcMain.handle('shell:openPath', async (_event, p: string) => {
  await shell.showItemInFolder(p);
});

function getMime(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.tiff': 'image/tiff',
    '.tif': 'image/tiff',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
  };
  return map[ext] ?? 'application/octet-stream';
}

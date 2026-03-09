import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  openFiles: (filters: Electron.FileFilter[]) =>
    ipcRenderer.invoke('dialog:openFiles', filters),
  saveFile: (filters: Electron.FileFilter[], defaultName: string) =>
    ipcRenderer.invoke('dialog:saveFile', filters, defaultName),
  readFile: (filePath: string) =>
    ipcRenderer.invoke('file:read', filePath),
  writeFile: (filePath: string, content: string) =>
    ipcRenderer.invoke('file:write', filePath, content),
  writeText: (filePath: string, text: string) =>
    ipcRenderer.invoke('file:writeText', filePath, text),
  readText: (filePath: string) =>
    ipcRenderer.invoke('file:readText', filePath),
  exportVideo: (frames: string[], outputPath: string, fps: number) =>
    ipcRenderer.invoke('ffmpeg:export', frames, outputPath, fps),
  segmentImage: (base64Image: string) =>
    ipcRenderer.invoke('python:segment', base64Image),
  openInFinder: (p: string) =>
    ipcRenderer.invoke('shell:openPath', p),
});

// Global electronAPI type declaration (single source of truth)
declare global {
  interface Window {
    electronAPI: {
      openFiles: (filters: Electron.FileFilter[]) => Promise<string[]>;
      saveFile: (filters: Electron.FileFilter[], defaultName: string) => Promise<string | null>;
      readFile: (filePath: string) => Promise<{ ok: boolean; data: string; mime: string }>;
      writeFile: (filePath: string, content: string) => Promise<{ ok: boolean; error?: string }>;
      writeText: (filePath: string, text: string) => Promise<{ ok: boolean; error?: string }>;
      readText: (filePath: string) => Promise<{ ok: boolean; text: string; error?: string }>;
      exportVideo: (frames: string[], outputPath: string, fps: number) => Promise<{ ok: boolean; error?: string }>;
      segmentImage: (base64Image: string) => Promise<{ ok: boolean; result?: { mask: string }; error?: string }>;
      openInFinder: (path: string) => Promise<void>;
    };
  }
}

export {};

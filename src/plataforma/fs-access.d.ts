// Partes da File System Access API que o Edge/Chrome têm, mas que não vêm na lib.dom do TypeScript.

type ModoPermissao = "read" | "readwrite";

interface FileSystemHandle {
  queryPermission(descritor?: { mode?: ModoPermissao }): Promise<PermissionState>;
  requestPermission(descritor?: { mode?: ModoPermissao }): Promise<PermissionState>;
}

interface FileSystemDirectoryHandle {
  values(): AsyncIterableIterator<FileSystemFileHandle | FileSystemDirectoryHandle>;
}

interface Window {
  showDirectoryPicker(opcoes?: {
    id?: string;
    mode?: ModoPermissao;
    startIn?: "desktop" | "documents" | "downloads" | "music" | "pictures" | "videos" | FileSystemHandle;
  }): Promise<FileSystemDirectoryHandle>;
  showSaveFilePicker?(opcoes?: {
    suggestedName?: string;
    id?: string;
    startIn?: "desktop" | "documents" | "downloads" | FileSystemHandle;
    types?: { description?: string; accept: Record<string, string[]> }[];
    excludeAcceptAllOption?: boolean;
  }): Promise<FileSystemFileHandle>;
}

interface NavigatorUAData {
  brands: { brand: string; version: string }[];
  mobile: boolean;
  platform: string;
}

interface Navigator {
  userAgentData?: NavigatorUAData;
  brave?: unknown;
}

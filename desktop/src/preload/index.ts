import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import {
  IPC,
  type AppSettings,
  type DesktopApi,
  type FloatMode,
  type LibraryTab,
  type ListWordsQuery,
} from "../shared/desktopApi";
import type { LoginRequest, RegisterRequest, User } from "@wordfloat/contracts";

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T): void => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

const api: DesktopApi = {
  bootstrap: () => ipcRenderer.invoke(IPC.bootstrap),

  auth: {
    register: (input: RegisterRequest) => ipcRenderer.invoke(IPC.authRegister, input),
    login: (input: LoginRequest) => ipcRenderer.invoke(IPC.authLogin, input),
    logout: () => ipcRenderer.invoke(IPC.authLogout),
  },

  words: {
    add: (word: string) => ipcRenderer.invoke(IPC.wordsAdd, word),
    list: (query: ListWordsQuery) => ipcRenderer.invoke(IPC.wordsList, query),
    get: (id: number) => ipcRenderer.invoke(IPC.wordsGet, id),
    remove: (id: number) => ipcRenderer.invoke(IPC.wordsRemove, id),
  },

  settings: {
    update: (patch: Partial<AppSettings>) => ipcRenderer.invoke(IPC.settingsUpdate, patch),
    testConnection: (serverUrl: string) =>
      ipcRenderer.invoke(IPC.settingsTestConnection, serverUrl),
  },

  window: {
    setMode: (mode: FloatMode) => ipcRenderer.invoke(IPC.windowSetMode, mode),
    hide: () => ipcRenderer.invoke(IPC.windowHide),
    showFloat: () => ipcRenderer.invoke(IPC.windowShowFloat),
    openLibrary: (tab?: LibraryTab) => ipcRenderer.invoke(IPC.windowOpenLibrary, tab ?? "words"),
  },

  onSessionChanged: (listener: (user: User | null) => void) =>
    subscribe<User | null>(IPC.sessionChanged, listener),
  onSettingsChanged: (listener: (settings: AppSettings) => void) =>
    subscribe<AppSettings>(IPC.settingsChanged, listener),
  onWordsChanged: (listener: () => void) => subscribe<void>(IPC.wordsChanged, listener),
  onFocusRequested: (listener: () => void) => subscribe<void>(IPC.focusRequested, listener),
  onLibraryTab: (listener: (tab: LibraryTab) => void) =>
    subscribe<LibraryTab>(IPC.libraryTab, listener),
};

contextBridge.exposeInMainWorld("wordfloat", api);
import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import {
  IPC,
  type AppSettings,
  type DesktopApi,
  type FloatMode,
  type LibraryTab,
  type ListWordsQuery,
} from "../shared/desktopApi";
import type {
  CreateAiProviderRequest,
  LoginRequest,
  RegisterRequest,
  StudyTranslation,
  UpdateAiProviderRequest,
  User,
} from "@wordfloat/contracts";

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
    changePassword: (currentPassword: string, newPassword: string) =>
      ipcRenderer.invoke(IPC.authChangePassword, currentPassword, newPassword),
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

  study: {
    startSession: () => ipcRenderer.invoke(IPC.studyStartSession),
    getSession: (id: number) => ipcRenderer.invoke(IPC.studyGetSession, id),
    submitAttempt: (sessionId: number, translations: StudyTranslation[]) =>
      ipcRenderer.invoke(IPC.studySubmitAttempt, sessionId, translations),
    stats: () => ipcRenderer.invoke(IPC.studyStats),
  },

  ai: {
    consent: () => ipcRenderer.invoke(IPC.aiConsent),
    acceptConsent: (version: string) => ipcRenderer.invoke(IPC.aiAcceptConsent, version),
    providers: () => ipcRenderer.invoke(IPC.aiProviders),
    createProvider: (input: CreateAiProviderRequest) =>
      ipcRenderer.invoke(IPC.aiCreateProvider, input),
    updateProvider: (id: number, patch: UpdateAiProviderRequest) =>
      ipcRenderer.invoke(IPC.aiUpdateProvider, id, patch),
    deleteProvider: (id: number) => ipcRenderer.invoke(IPC.aiDeleteProvider, id),
    testProvider: (id: number, modelId?: number) =>
      ipcRenderer.invoke(IPC.aiTestProvider, id, modelId),
    importModels: (id: number) => ipcRenderer.invoke(IPC.aiImportModels, id),
    models: () => ipcRenderer.invoke(IPC.aiModels),
    updateSettings: (defaultModelId: number | null) =>
      ipcRenderer.invoke(IPC.aiUpdateSettings, defaultModelId),
  },

  window: {
    setMode: (mode: FloatMode) => ipcRenderer.invoke(IPC.windowSetMode, mode),
    hide: () => ipcRenderer.invoke(IPC.windowHide),
    showFloat: () => ipcRenderer.invoke(IPC.windowShowFloat),
    openLibrary: (tab?: LibraryTab) => ipcRenderer.invoke(IPC.windowOpenLibrary, tab ?? "words"),
    openStudy: () => ipcRenderer.invoke(IPC.windowOpenStudy),
    openExternal: (url: string) => ipcRenderer.invoke(IPC.systemOpenExternal, url),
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
import type {
  AddWordResponse,
  AiConsentResponse,
  AiModelsResponse,
  AiProvider,
  AiProviderListResponse,
  AiSettingsResponse,
  ClientErrorCode,
  CreateAiProviderRequest,
  ErrorCode,
  HealthResponse,
  ImportAiModelsResponse,
  ListWordsResponse,
  LoginRequest,
  MasteryState,
  RegisterRequest,
  StudyAttemptResult,
  StudySessionDetail,
  StudyStats,
  StudyTranslation,
  TestAiProviderResponse,
  UpdateAiProviderRequest,
  User,
  WordRecord,
} from "@wordfloat/contracts";

/** 桌面端持久化设置。 */
export interface AppSettings {
  /** 服务端地址，例如 http://127.0.0.1:3000 */
  serverUrl: string;
  /** Electron accelerator，例如 CommandOrControl+Alt+W */
  shortcut: string;
  /** 失焦自动隐藏悬浮窗 */
  hideOnBlur: boolean;
  /** 开机自启 */
  launchAtLogin: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  serverUrl: "http://127.0.0.1:3000",
  shortcut: "CommandOrControl+Alt+W",
  hideOnBlur: true,
  launchAtLogin: false,
};

export interface BootstrapData {
  settings: AppSettings;
  /** null 表示未登录 */
  user: User | null;
}

export interface ApiError {
  code: ErrorCode | ClientErrorCode;
  message: string;
  status?: number;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export interface ListWordsQuery {
  q?: string;
  state?: MasteryState;
  page?: number;
  size?: number;
}

export type FloatMode = "collapsed" | "expanded" | "auth";

export type LibraryTab = "words" | "settings";

/**
 * 渲染进程可用的全部能力。token 永远不经过该接口：
 * 网络请求由主进程携带加密保存的 JWT 发出。
 */
export interface DesktopApi {
  bootstrap(): Promise<BootstrapData>;

  auth: {
    register(input: RegisterRequest): Promise<ApiResult<{ user: User }>>;
    login(input: LoginRequest): Promise<ApiResult<{ user: User }>>;
    changePassword(
      currentPassword: string,
      newPassword: string,
    ): Promise<ApiResult<{ changed: true }>>;
    logout(): Promise<void>;
  };

  words: {
    add(word: string): Promise<ApiResult<AddWordResponse>>;
    list(query: ListWordsQuery): Promise<ApiResult<ListWordsResponse>>;
    get(id: number): Promise<ApiResult<WordRecord>>;
    remove(id: number): Promise<ApiResult<{ deleted: boolean; id: number }>>;
  };

  settings: {
    update(patch: Partial<AppSettings>): Promise<ApiResult<AppSettings>>;
    testConnection(serverUrl: string): Promise<ApiResult<HealthResponse>>;
  };

  study: {
    startSession(): Promise<ApiResult<StudySessionDetail>>;
    getSession(id: number): Promise<ApiResult<StudySessionDetail>>;
    submitAttempt(
      sessionId: number,
      translations: StudyTranslation[],
    ): Promise<ApiResult<StudyAttemptResult>>;
    stats(): Promise<ApiResult<StudyStats>>;
  };

  ai: {
    consent(): Promise<ApiResult<AiConsentResponse>>;
    acceptConsent(version: string): Promise<ApiResult<AiConsentResponse>>;
    providers(): Promise<ApiResult<AiProviderListResponse>>;
    createProvider(input: CreateAiProviderRequest): Promise<ApiResult<AiProvider>>;
    updateProvider(
      id: number,
      patch: UpdateAiProviderRequest,
    ): Promise<ApiResult<AiProvider>>;
    deleteProvider(id: number): Promise<ApiResult<{ deleted: true; id: number }>>;
    testProvider(
      id: number,
      modelId?: number,
    ): Promise<ApiResult<TestAiProviderResponse>>;
    importModels(id: number): Promise<ApiResult<ImportAiModelsResponse>>;
    models(): Promise<ApiResult<AiModelsResponse>>;
    updateSettings(defaultModelId: number | null): Promise<ApiResult<AiSettingsResponse>>;
  };

  window: {
    setMode(mode: FloatMode): Promise<void>;
    hide(): Promise<void>;
    showFloat(): Promise<void>;
    openLibrary(tab?: LibraryTab): Promise<void>;
    openStudy(): Promise<void>;
    openExternal(url: string): Promise<void>;
  };

  onSessionChanged(listener: (user: User | null) => void): () => void;
  onSettingsChanged(listener: (settings: AppSettings) => void): () => void;
  onWordsChanged(listener: () => void): () => void;
  onFocusRequested(listener: () => void): () => void;
  onLibraryTab(listener: (tab: LibraryTab) => void): () => void;
}

/** IPC 频道名集中定义，主进程与 preload 共用。 */
export const IPC = {
  bootstrap: "app:bootstrap",
  authRegister: "auth:register",
  authLogin: "auth:login",
  authChangePassword: "auth:change-password",
  authLogout: "auth:logout",
  wordsAdd: "words:add",
  wordsList: "words:list",
  wordsGet: "words:get",
  wordsRemove: "words:remove",
  settingsUpdate: "settings:update",
  settingsTestConnection: "settings:test-connection",
  studyStartSession: "study:start-session",
  studyGetSession: "study:get-session",
  studySubmitAttempt: "study:submit-attempt",
  studyStats: "study:stats",
  aiConsent: "ai:consent",
  aiAcceptConsent: "ai:accept-consent",
  aiProviders: "ai:providers",
  aiCreateProvider: "ai:create-provider",
  aiUpdateProvider: "ai:update-provider",
  aiDeleteProvider: "ai:delete-provider",
  aiTestProvider: "ai:test-provider",
  aiImportModels: "ai:import-models",
  aiModels: "ai:models",
  aiUpdateSettings: "ai:update-settings",
  windowSetMode: "window:set-mode",
  windowHide: "window:hide",
  windowShowFloat: "window:show-float",
  windowOpenLibrary: "window:open-library",
  windowOpenStudy: "window:open-study",
  systemOpenExternal: "system:open-external",
  sessionChanged: "event:session-changed",
  settingsChanged: "event:settings-changed",
  wordsChanged: "event:words-changed",
  focusRequested: "event:focus-requested",
  libraryTab: "event:library-tab",
} as const;
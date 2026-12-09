import type { App } from "electron";
import type {
  DeleteWordResponse,
  HealthResponse,
  ListWordsResponse,
  LoginRequest,
  RegisterRequest,
  User,
  WordRecord,
} from "@wordfloat/contracts";
import {
  IPC,
  type ApiError,
  type ApiResult,
  type AppSettings,
  type ListWordsQuery,
} from "../shared/desktopApi";
import type { SettingsStore } from "./settingsStore";
import { normalizeServerUrl, normalizeSettings } from "./settingsStore";
import { ApiRequestError, ServerApi } from "./serverApi";
import type { StoredSession, TokenStore } from "./tokenStore";
import type { WindowManager } from "./windowManager";

export interface AppControllerOptions {
  app: App;
  settings: SettingsStore;
  tokenStore: TokenStore;
  windows: WindowManager;
}

/**
 * 应用业务控制器：持有唯一的内存会话与 ServerApi，
 * 负责登录态持久化（safeStorage）、设置副作用（快捷键/开机自启）与事件广播。
 */
export class AppController {
  private session: StoredSession | null = null;
  readonly api: ServerApi;

  constructor(private readonly options: AppControllerOptions) {
    this.api = new ServerApi(
      () => options.settings.get().serverUrl,
      () => this.session?.token ?? null,
    );
  }

  /** 读取加密保存的会话；必须在注册 IPC 之前完成。 */
  async initialize(): Promise<void> {
    this.session = await this.options.tokenStore.load();
  }

  getSettings(): AppSettings {
    return this.options.settings.get();
  }

  getUser(): User | null {
    return this.session?.user ?? null;
  }

  async register(input: RegisterRequest): Promise<ApiResult<{ user: User }>> {
    try {
      const auth = await this.api.register(input);
      return await this.acceptSession(auth.token, auth.user);
    } catch (error) {
      return fail(error);
    }
  }

  async login(input: LoginRequest): Promise<ApiResult<{ user: User }>> {
    try {
      const auth = await this.api.login(input);
      return await this.acceptSession(auth.token, auth.user);
    } catch (error) {
      return fail(error);
    }
  }

  logout(): void {
    this.clearSession();
  }

  addWord(word: string): Promise<ApiResult<{ word: WordRecord; created: boolean }>> {
    return this.withSession(async () => {
      const result = await this.api.addWord(word);
      this.options.windows.broadcast(IPC.wordsChanged);
      return result;
    });
  }

  listWords(query: ListWordsQuery): Promise<ApiResult<ListWordsResponse>> {
    return this.withSession(() => this.api.listWords(query));
  }

  getWord(id: number): Promise<ApiResult<WordRecord>> {
    return this.withSession(() => this.api.getWord(id));
  }

  removeWord(id: number): Promise<ApiResult<DeleteWordResponse>> {
    return this.withSession(async () => {
      const result = await this.api.removeWord(id);
      this.options.windows.broadcast(IPC.wordsChanged);
      return result;
    });
  }

  async testConnection(serverUrl: string): Promise<ApiResult<HealthResponse>> {
    try {
      const normalized = normalizeServerUrl(serverUrl);
      return { ok: true, data: await this.api.health(normalized) };
    } catch (error) {
      return fail(error);
    }
  }

  async updateSettings(patch: Partial<AppSettings>): Promise<ApiResult<AppSettings>> {
    const current = this.options.settings.get();
    let next: AppSettings;
    try {
      next = normalizeSettings(current, patch);
    } catch (error) {
      return fail(error);
    }

    if (next.shortcut !== current.shortcut && !this.options.windows.applyShortcut(next.shortcut)) {
      return failMessage(`快捷键 ${next.shortcut} 注册失败，可能被其他程序占用`);
    }

    try {
      if (next.launchAtLogin !== current.launchAtLogin) {
        this.options.app.setLoginItemSettings({ openAtLogin: next.launchAtLogin });
      }
      this.options.settings.replace(next);
    } catch (error) {
      return fail(error);
    }

    this.options.windows.broadcast(IPC.settingsChanged, next);
    return { ok: true, data: next };
  }

  private async acceptSession(token: string, user: User): Promise<ApiResult<{ user: User }>> {
    const session: StoredSession = { token, user };
    try {
      await this.options.tokenStore.save(session);
    } catch (error) {
      this.session = null;
      return failMessage(error instanceof Error ? error.message : "无法保存登录状态", "STORAGE_ERROR");
    }
    this.session = session;
    this.options.windows.broadcast(IPC.sessionChanged, user);
    return { ok: true, data: { user } };
  }

  private clearSession(): void {
    this.session = null;
    this.options.tokenStore.clear();
    this.options.windows.broadcast(IPC.sessionChanged, null);
  }

  private async withSession<T>(action: () => Promise<T>): Promise<ApiResult<T>> {
    if (!this.session) {
      return { ok: false, error: { code: "UNAUTHORIZED", message: "请先登录" } };
    }
    try {
      return { ok: true, data: await action() };
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) {
        this.clearSession();
      }
      return fail(error);
    }
  }
}

function fail(error: unknown): { ok: false; error: ApiError } {
  if (error instanceof ApiRequestError) {
    return {
      ok: false,
      error: { code: error.code, message: error.message, status: error.status },
    };
  }
  if (error instanceof Error) {
    return { ok: false, error: { code: "UNKNOWN_ERROR", message: error.message } };
  }
  return { ok: false, error: { code: "UNKNOWN_ERROR", message: "未知错误" } };
}

function failMessage(
  message: string,
  code: ApiError["code"] = "UNKNOWN_ERROR",
): { ok: false; error: ApiError } {
  return { ok: false, error: { code, message } };
}
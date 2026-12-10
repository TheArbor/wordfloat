import { ipcMain, shell } from "electron";
import type {
  CreateAiProviderRequest,
  LoginRequest,
  RegisterRequest,
  StudyTranslation,
  UpdateAiProviderRequest,
} from "@wordfloat/contracts";
import {
  IPC,
  type AppSettings,
  type FloatMode,
  type LibraryTab,
  type ListWordsQuery,
} from "../shared/desktopApi";
import type { AppController } from "./appController";
import type { WindowManager } from "./windowManager";

/** 注册全部 IPC handler。参数在这里做最小化运行时校验，业务校验仍在服务端。 */
export function registerIpcHandlers(controller: AppController, windows: WindowManager): void {
  ipcMain.handle(IPC.bootstrap, () => ({
    settings: controller.getSettings(),
    user: controller.getUser(),
  }));

  ipcMain.handle(IPC.authRegister, (_event, input: RegisterRequest) => controller.register(input));
  ipcMain.handle(IPC.authLogin, (_event, input: LoginRequest) => controller.login(input));
  ipcMain.handle(
    IPC.authChangePassword,
    (_event, currentPassword: unknown, newPassword: unknown) =>
      controller.changePassword(
        typeof currentPassword === "string" ? currentPassword : "",
        typeof newPassword === "string" ? newPassword : "",
      ),
  );
  ipcMain.handle(IPC.authLogout, () => {
    controller.logout();
  });

  ipcMain.handle(IPC.wordsAdd, (_event, word: unknown) =>
    controller.addWord(typeof word === "string" ? word : ""),
  );
  ipcMain.handle(IPC.wordsList, (_event, rawQuery: unknown) =>
    controller.listWords(normalizeListQuery(rawQuery)),
  );
  ipcMain.handle(IPC.wordsGet, (_event, id: unknown) =>
    controller.getWord(typeof id === "number" ? id : Number.NaN),
  );
  ipcMain.handle(IPC.wordsRemove, (_event, id: unknown) =>
    controller.removeWord(typeof id === "number" ? id : Number.NaN),
  );

  ipcMain.handle(IPC.settingsUpdate, (_event, patch: Partial<AppSettings>) =>
    controller.updateSettings(patch ?? {}),
  );
  ipcMain.handle(IPC.settingsTestConnection, (_event, serverUrl: unknown) =>
    controller.testConnection(typeof serverUrl === "string" ? serverUrl : ""),
  );

  ipcMain.handle(IPC.studyStartSession, () => controller.startStudySession());
  ipcMain.handle(IPC.studyGetSession, (_event, id: unknown) =>
    controller.getStudySession(typeof id === "number" ? id : Number.NaN),
  );
  ipcMain.handle(
    IPC.studySubmitAttempt,
    (_event, sessionId: unknown, translations: unknown) =>
      controller.submitStudyAttempt(
        typeof sessionId === "number" ? sessionId : Number.NaN,
        normalizeTranslations(translations),
      ),
  );
  ipcMain.handle(IPC.studyStats, () => controller.studyStats());

  ipcMain.handle(IPC.aiConsent, () => controller.aiConsent());
  ipcMain.handle(IPC.aiAcceptConsent, (_event, version: unknown) =>
    controller.acceptAiConsent(typeof version === "string" ? version : ""),
  );
  ipcMain.handle(IPC.aiProviders, () => controller.aiProviders());
  ipcMain.handle(IPC.aiCreateProvider, (_event, input: CreateAiProviderRequest) =>
    controller.createAiProvider(input),
  );
  ipcMain.handle(
    IPC.aiUpdateProvider,
    (_event, id: unknown, patch: UpdateAiProviderRequest) =>
      controller.updateAiProvider(typeof id === "number" ? id : Number.NaN, patch),
  );
  ipcMain.handle(IPC.aiDeleteProvider, (_event, id: unknown) =>
    controller.deleteAiProvider(typeof id === "number" ? id : Number.NaN),
  );
  ipcMain.handle(
    IPC.aiTestProvider,
    (_event, id: unknown, modelId: unknown) =>
      controller.testAiProvider(
        typeof id === "number" ? id : Number.NaN,
        typeof modelId === "number" ? modelId : undefined,
      ),
  );
  ipcMain.handle(IPC.aiImportModels, (_event, id: unknown) =>
    controller.importAiModels(typeof id === "number" ? id : Number.NaN),
  );
  ipcMain.handle(IPC.aiModels, () => controller.aiModels());
  ipcMain.handle(IPC.aiUpdateSettings, (_event, defaultModelId: unknown) =>
    controller.updateAiSettings(
      defaultModelId === null
        ? null
        : typeof defaultModelId === "number"
          ? defaultModelId
          : Number.NaN,
    ),
  );

  ipcMain.handle(IPC.windowSetMode, (_event, mode: FloatMode) => {
    if (mode === "collapsed" || mode === "expanded" || mode === "auth") {
      windows.setFloatMode(mode);
    }
  });
  ipcMain.handle(IPC.windowHide, () => windows.hideFloat());
  ipcMain.handle(IPC.windowShowFloat, () => windows.showFloat());
  ipcMain.handle(IPC.windowOpenLibrary, (_event, tab: LibraryTab) => {
    windows.openLibrary(tab === "settings" ? "settings" : "words");
  });
  ipcMain.handle(IPC.windowOpenStudy, () => windows.openStudy());
  ipcMain.handle(IPC.systemOpenExternal, async (_event, url: unknown) => {
    if (typeof url !== "string") return;
    if (!/^https?:\/\//i.test(url)) return;
    await shell.openExternal(url);
  });
}

function normalizeListQuery(raw: unknown): ListWordsQuery {
  if (typeof raw !== "object" || raw === null) return {};
  const value = raw as Record<string, unknown>;
  return {
    q: typeof value.q === "string" ? value.q : undefined,
    state:
      value.state === "learning" || value.state === "mastered"
        ? value.state
        : undefined,
    page: typeof value.page === "number" ? value.page : undefined,
    size: typeof value.size === "number" ? value.size : undefined,
  };
}

function normalizeTranslations(raw: unknown): StudyTranslation[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is StudyTranslation =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as StudyTranslation).materialId === "number" &&
        typeof (item as StudyTranslation).text === "string",
    )
    .map((item) => ({ materialId: item.materialId, text: item.text }));
}

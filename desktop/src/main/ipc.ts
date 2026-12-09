import { ipcMain } from "electron";
import type { LoginRequest, RegisterRequest } from "@wordfloat/contracts";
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
}

function normalizeListQuery(raw: unknown): ListWordsQuery {
  if (typeof raw !== "object" || raw === null) return {};
  const value = raw as Record<string, unknown>;
  return {
    q: typeof value.q === "string" ? value.q : undefined,
    page: typeof value.page === "number" ? value.page : undefined,
    size: typeof value.size === "number" ? value.size : undefined,
  };
}
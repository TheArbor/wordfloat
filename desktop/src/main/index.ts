import path from "node:path";
import { app, session } from "electron";
import { AppController } from "./appController";
import { registerIpcHandlers } from "./ipc";
import { SettingsStore } from "./settingsStore";
import { TokenStore } from "./tokenStore";
import { WindowManager } from "./windowManager";

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  let windows: WindowManager | null = null;

  app.on("second-instance", () => {
    windows?.showFloat();
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId("com.wordfloat.desktop");

    if (app.isPackaged) {
      // 开发模式下 Vite 需要内联脚本/HMR，不注入 CSP；打包后收紧到最小权限。
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            "Content-Security-Policy": [
              "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'",
            ],
          },
        });
      });
    }

    const userData = app.getPath("userData");
    const settings = new SettingsStore(path.join(userData, "settings.json"));
    const tokenStore = new TokenStore(path.join(userData, "session.enc"));

    const manager = new WindowManager(() => settings.get());
    const controller = new AppController({
      app,
      settings,
      tokenStore,
      windows: manager,
    });
    await controller.initialize();
    windows = manager;

    registerIpcHandlers(controller, manager);
    manager.createFloatWindow();
    manager.createTray();

    const current = settings.get();
    if (!manager.applyShortcut(current.shortcut)) {
      console.warn(`[wordfloat] 全局快捷键注册失败：${current.shortcut}`);
    }
    try {
      app.setLoginItemSettings({ openAtLogin: current.launchAtLogin });
    } catch (error) {
      console.warn("[wordfloat] 设置开机自启失败：", error);
    }
  });

  // 托盘常驻应用：关闭所有窗口不退出。
  app.on("window-all-closed", () => {});

  app.on("activate", () => {
    windows?.showFloat();
  });

  app.on("before-quit", () => {
    windows?.dispose();
  });
}
import path from "node:path";
import {
  app,
  BrowserWindow,
  globalShortcut,
  Menu,
  nativeImage,
  screen,
  Tray,
  type WebContents,
} from "electron";
import { IPC, type AppSettings, type FloatMode, type LibraryTab } from "../shared/desktopApi";

const FLOAT_WIDTH = 360;
const FLOAT_COLLAPSED_HEIGHT = 120;
const FLOAT_EXPANDED_HEIGHT = 440;
const SCREEN_MARGIN = 24;

interface WeatherDims {
  width: number;
  height: number;
}

const MODE_DIMS: Record<FloatMode, WeatherDims> = {
  collapsed: { width: FLOAT_WIDTH, height: FLOAT_COLLAPSED_HEIGHT },
  expanded: { width: FLOAT_WIDTH, height: FLOAT_EXPANDED_HEIGHT },
  auth: { width: FLOAT_WIDTH, height: FLOAT_EXPANDED_HEIGHT },
};

/**
 * 窗口与托盘管理：悬浮窗、单词本窗口、托盘菜单、全局快捷键。
 * 其它模块只通过这里的方法控制窗口，避免散落的 BrowserWindow 逻辑。
 */
export class WindowManager {
  private floatWindow: BrowserWindow | null = null;
  private libraryWindow: BrowserWindow | null = null;
  private studyWindow: BrowserWindow | null = null;
  private tray: Tray | null = null;
  private currentShortcut: string | null = null;
  private floatMode: FloatMode = "collapsed";
  private quitting = false;

  constructor(private readonly getSettings: () => AppSettings) {}

  createFloatWindow(): BrowserWindow {
    if (this.floatWindow && !this.floatWindow.isDestroyed()) return this.floatWindow;

    const workArea = screen.getPrimaryDisplay().workArea;
    const win = new BrowserWindow({
      width: FLOAT_WIDTH,
      height: FLOAT_COLLAPSED_HEIGHT,
      x: workArea.x + workArea.width - FLOAT_WIDTH - SCREEN_MARGIN,
      y: workArea.y + workArea.height - FLOAT_COLLAPSED_HEIGHT - SCREEN_MARGIN,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      hasShadow: true,
      webPreferences: {
        preload: path.join(__dirname, "../preload/index.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    win.setAlwaysOnTop(true, "screen-saver");
    win.setMenuBarVisibility(false);
    this.harden(win.webContents);

    win.on("blur", () => {
      if (this.quitting) return;
      if (!this.getSettings().hideOnBlur) return;
      if (win.webContents.isDevToolsOpened()) return;
      win.hide();
    });

    win.on("close", (event) => {
      if (this.quitting) return;
      event.preventDefault();
      win.hide();
    });

    win.on("show", () => {
      if (!win.webContents.isLoading()) {
        win.webContents.send(IPC.focusRequested);
      }
    });

    this.floatWindow = win;
    this.loadRenderer(win, "");
    win.once("ready-to-show", () => {
      win.showInactive();
      win.webContents.send(IPC.focusRequested);
    });
    return win;
  }

  showFloat(): void {
    const win = this.floatWindow ?? this.createFloatWindow();
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    // Windows 下隐藏期间 setBounds 可能不保留，重新显示后按当前模式再校正一次。
    if (this.floatMode !== "collapsed") {
      this.resizeFloat(this.floatMode);
    }
  }

  toggleFloat(): void {
    const win = this.floatWindow ?? this.createFloatWindow();
    if (win.isVisible() && !win.isMinimized()) {
      win.hide();
    } else {
      this.showFloat();
    }
  }

  hideFloat(): void {
    this.floatWindow?.hide();
  }

  setFloatMode(mode: FloatMode): void {
    this.floatMode = mode;
    this.resizeFloat(mode);
  }

  private resizeFloat(mode: FloatMode): void {
    const win = this.floatWindow;
    if (!win || win.isDestroyed()) return;
    const dims = MODE_DIMS[mode];
    const bounds = win.getBounds();
    const display = screen.getDisplayMatching(bounds);
    const area = display.workArea;

    // 以窗口底边为锚点向上伸展，避免突然越过屏幕底部。
    let y = bounds.y + bounds.height - dims.height;
    y = Math.max(area.y, Math.min(y, area.y + area.height - dims.height));

    win.setBounds(
      {
        x: bounds.x,
        y,
        width: dims.width,
        height: dims.height,
      },
      false,
    );
  }

  openLibrary(tab: LibraryTab = "words"): void {
    if (this.libraryWindow && !this.libraryWindow.isDestroyed()) {
      this.libraryWindow.show();
      this.libraryWindow.focus();
      this.libraryWindow.webContents.send(IPC.libraryTab, tab);
      return;
    }

    const win = new BrowserWindow({
      width: 860,
      height: 640,
      minWidth: 760,
      minHeight: 540,
      title: "WordFloat 单词本",
      backgroundColor: "#0b0f14",
      show: false,
      autoHideMenuBar: true,
      icon: this.resourcePath("icon.png"),
      webPreferences: {
        preload: path.join(__dirname, "../preload/index.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    this.harden(win.webContents);
    win.on("closed", () => {
      this.libraryWindow = null;
    });

    this.libraryWindow = win;
    this.loadRenderer(win, `/library?tab=${tab}`);
    win.once("ready-to-show", () => {
      win.show();
      win.focus();
    });
  }

  openStudy(): void {
    if (this.studyWindow && !this.studyWindow.isDestroyed()) {
      this.studyWindow.show();
      this.studyWindow.focus();
      return;
    }

    const win = new BrowserWindow({
      width: 1040,
      height: 760,
      minWidth: 900,
      minHeight: 640,
      title: "WordFloat 学习",
      backgroundColor: "#0b0f14",
      show: false,
      autoHideMenuBar: true,
      icon: this.resourcePath("icon.png"),
      webPreferences: {
        preload: path.join(__dirname, "../preload/index.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    this.harden(win.webContents);
    win.on("closed", () => {
      this.studyWindow = null;
    });

    this.studyWindow = win;
    this.loadRenderer(win, "/study");
    win.once("ready-to-show", () => {
      win.show();
      win.focus();
    });
  }

  createTray(): void {
    if (this.tray) return;
    const icon = nativeImage.createFromPath(this.resourcePath("tray.png"));
    this.tray = new Tray(icon);
    this.tray.setToolTip("WordFloat 英语生词");
    this.tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "显示 / 隐藏悬浮窗", click: () => this.toggleFloat() },
        { label: "打开单词本", click: () => this.openLibrary("words") },
        { type: "separator" },
        { label: "退出 WordFloat", click: () => this.quit() },
      ]),
    );
    this.tray.on("click", () => this.toggleFloat());
  }

  /** 注册全局快捷键；失败时恢复旧快捷键并返回 false。 */
  applyShortcut(accelerator: string): boolean {
    const previous = this.currentShortcut;
    if (previous) globalShortcut.unregister(previous);
    try {
      const registered = globalShortcut.register(accelerator, () => this.toggleFloat());
      if (!registered) {
        if (previous) globalShortcut.register(previous, () => this.toggleFloat());
        return false;
      }
      this.currentShortcut = accelerator;
      return true;
    } catch {
      if (previous) globalShortcut.register(previous, () => this.toggleFloat());
      return false;
    }
  }

  broadcast(channel: string, payload?: unknown): void {
    for (const win of [this.floatWindow, this.libraryWindow, this.studyWindow]) {
      if (win && !win.isDestroyed()) {
        win.webContents.send(channel, payload);
      }
    }
  }

  quit(): void {
    this.quitting = true;
    app.quit();
  }

  dispose(): void {
    this.quitting = true;
    if (this.currentShortcut) {
      globalShortcut.unregister(this.currentShortcut);
      this.currentShortcut = null;
    }
    this.tray?.destroy();
    this.tray = null;
  }

  private harden(webContents: WebContents): void {
    webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    webContents.on("will-navigate", (event, url) => {
      if (url !== webContents.getURL()) event.preventDefault();
    });
  }

  private loadRenderer(win: BrowserWindow, hash: string): void {
    const devServerUrl = process.env.ELECTRON_RENDERER_URL;
    if (devServerUrl) {
      void win.loadURL(`${devServerUrl}${hash ? `#${hash}` : ""}`);
      return;
    }
    void win.loadFile(path.join(__dirname, "../renderer/index.html"), hash ? { hash } : undefined);
  }

  private resourcePath(file: string): string {
    return app.isPackaged
      ? path.join(process.resourcesPath, file)
      : path.join(app.getAppPath(), "resources", file);
  }
}
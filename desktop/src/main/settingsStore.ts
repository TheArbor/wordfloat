import fs from "node:fs";
import path from "node:path";
import { DEFAULT_SETTINGS, type AppSettings } from "../shared/desktopApi";

/**
 * 设置存储：userData/settings.json。写入使用临时文件 + rename，避免半截文件。
 */
export class SettingsStore {
  private settings: AppSettings;

  constructor(private readonly filePath: string) {
    this.settings = this.load();
  }

  get(): AppSettings {
    return { ...this.settings };
  }

  replace(next: AppSettings): void {
    this.settings = { ...next };
    this.persist();
  }

  private load(): AppSettings {
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8")) as Partial<AppSettings>;
      return normalizeSettings(DEFAULT_SETTINGS, raw);
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  private persist(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const temp = `${this.filePath}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(this.settings, null, 2), "utf8");
    fs.renameSync(temp, this.filePath);
  }
}

/** 合并并校验设置；非法值抛出可读错误。 */
export function normalizeSettings(current: AppSettings, patch: Partial<AppSettings>): AppSettings {
  const next: AppSettings = { ...current, ...patch };

  if (typeof next.serverUrl !== "string" || !next.serverUrl.trim()) {
    throw new Error("服务端地址不能为空");
  }
  next.serverUrl = normalizeServerUrl(next.serverUrl);

  if (typeof next.shortcut !== "string" || !next.shortcut.trim()) {
    throw new Error("快捷键不能为空");
  }
  next.shortcut = next.shortcut.trim();

  if (typeof next.hideOnBlur !== "boolean" || typeof next.launchAtLogin !== "boolean") {
    throw new Error("设置项类型不正确");
  }
  return next;
}

export function normalizeServerUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("服务端地址不是合法 URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("服务端地址必须以 http:// 或 https:// 开头");
  }
  return url.toString().replace(/\/+$/, "");
}
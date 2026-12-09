import fs from "node:fs";
import path from "node:path";
import { safeStorage } from "electron";
import type { User } from "@wordfloat/contracts";

export interface StoredSession {
  token: string;
  user: User;
}

interface SessionFile {
  /** safeStorage 加密后的 JWT（base64） */
  encryptedToken: string;
  /** 用户展示信息，非敏感 */
  user: User;
}

/**
 * JWT 只保存在主进程，并通过 Electron safeStorage（Windows 下为 DPAPI）加密落盘。
 * 渲染进程永远拿不到 token，也不使用 localStorage。
 *
 * Electron 30+ 推荐使用异步 API（isAsyncEncryptionAvailable / encryptStringAsync /
 * decryptStringAsync），可兼容 Windows DPAPI、macOS Keychain 与 Linux Secret Service。
 */
export class TokenStore {
  constructor(private readonly filePath: string) {}

  async load(): Promise<StoredSession | null> {
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8")) as SessionFile;
      if (!raw.encryptedToken || !raw.user) return null;
      if (!(await safeStorage.isAsyncEncryptionAvailable())) return null;

      const decrypted = await safeStorage.decryptStringAsync(
        Buffer.from(raw.encryptedToken, "base64"),
      );
      if (!decrypted.result) return null;

      const session: StoredSession = { token: decrypted.result, user: raw.user };
      if (decrypted.shouldReEncrypt) {
        // 系统密钥轮换后，把旧密文重新加密写回。
        await this.save(session);
      }
      return session;
    } catch {
      return null;
    }
  }

  async save(session: StoredSession): Promise<void> {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) {
      throw new Error("当前系统不支持安全存储（safeStorage），无法保存登录状态");
    }
    const encrypted = await safeStorage.encryptStringAsync(session.token);
    const payload: SessionFile = {
      encryptedToken: encrypted.toString("base64"),
      user: session.user,
    };
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const temp = `${this.filePath}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(payload), "utf8");
    fs.renameSync(temp, this.filePath);
  }

  clear(): void {
    fs.rmSync(this.filePath, { force: true });
  }
}
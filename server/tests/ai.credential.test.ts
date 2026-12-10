import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadCredentialCipher } from "../src/modules/aiConfig/credentialCipher";

let tempDir: string | null = null;

afterEach(() => {
  if (tempDir) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
});

describe("CREDENTIALS_KEY 密钥来源", () => {
  it("未配置时在数据库同目录生成 credentials.key，后续复用", () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "wordfloat-cred-"));
    const databasePath = path.join(tempDir, "wordfloat.db");

    const first = loadCredentialCipher(databasePath, null);
    expect(first.generated).toBe(true);
    expect(first.keyPath).toBe(path.join(tempDir, "credentials.key"));
    expect(fs.existsSync(first.keyPath!)).toBe(true);
    const encrypted = first.cipher.encrypt("sk-secret-1234");
    expect(first.cipher.decrypt(encrypted)).toBe("sk-secret-1234");

    const second = loadCredentialCipher(databasePath, null);
    expect(second.generated).toBe(false);
    expect(second.cipher.decrypt(encrypted)).toBe("sk-secret-1234");
  });
});
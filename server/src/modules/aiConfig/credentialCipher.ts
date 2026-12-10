import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export class CredentialError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CredentialError";
  }
}

export interface CredentialCipher {
  encrypt(plaintext: string): string;
  decrypt(ciphertext: string): string;
}

export interface LoadedCredentialCipher {
  cipher: CredentialCipher;
  generated: boolean;
  keyPath: string | null;
}

/**
 * AES-256-GCM 加密。密文格式：v1.<iv>.<tag>.<ciphertext>（base64url）。
 * Key 来源优先 CREDENTIALS_KEY；未配置时在 DATABASE_PATH 同目录生成 credentials.key。
 */
export function loadCredentialCipher(
  databasePath: string,
  encodedKey: string | null,
): LoadedCredentialCipher {
  if (encodedKey) {
    return {
      cipher: new AesGcmCredentialCipher(decodeKey(encodedKey)),
      generated: false,
      keyPath: null,
    };
  }

  const directory =
    databasePath === ":memory:"
      ? path.resolve(process.cwd(), "data")
      : path.dirname(path.resolve(databasePath));
  const keyPath = path.join(directory, "credentials.key");

  if (fs.existsSync(keyPath)) {
    const stored = fs.readFileSync(keyPath, "utf8").trim();
    return {
      cipher: new AesGcmCredentialCipher(decodeKey(stored)),
      generated: false,
      keyPath,
    };
  }

  fs.mkdirSync(directory, { recursive: true });
  const key = crypto.randomBytes(32);
  fs.writeFileSync(keyPath, key.toString("base64"), { encoding: "utf8", mode: 0o600 });
  try {
    fs.chmodSync(keyPath, 0o600);
  } catch {
    // Windows 上 chmod 语义有限；文件仍只在本机数据目录
  }
  return {
    cipher: new AesGcmCredentialCipher(key),
    generated: true,
    keyPath,
  };
}

export class AesGcmCredentialCipher implements CredentialCipher {
  constructor(private readonly key: Buffer) {
    if (key.length !== 32) {
      throw new CredentialError("CREDENTIALS_KEY 必须是 base64 编码的 32 字节密钥");
    }
  }

  encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", this.key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(plaintext, "utf8"),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return [
      "v1",
      iv.toString("base64url"),
      tag.toString("base64url"),
      ciphertext.toString("base64url"),
    ].join(".");
  }

  decrypt(ciphertext: string): string {
    const [version, ivText, tagText, dataText] = ciphertext.split(".");
    if (version !== "v1" || !ivText || !tagText || dataText === undefined) {
      throw new CredentialError("凭据密文格式不正确");
    }
    try {
      const decipher = crypto.createDecipheriv(
        "aes-256-gcm",
        this.key,
        Buffer.from(ivText, "base64url"),
      );
      decipher.setAuthTag(Buffer.from(tagText, "base64url"));
      return Buffer.concat([
        decipher.update(Buffer.from(dataText, "base64url")),
        decipher.final(),
      ]).toString("utf8");
    } catch {
      throw new CredentialError("无法解密 API Key");
    }
  }
}

export function keyHintFor(apiKey: string): string {
  const key = apiKey.trim();
  if (key.length <= 8) return "…";
  const prefix = key.startsWith("sk-") ? "sk-" : key.slice(0, 2);
  return `${prefix}…${key.slice(-4)}`;
}

function decodeKey(value: string): Buffer {
  let key: Buffer;
  try {
    key = Buffer.from(value.trim(), "base64");
  } catch {
    throw new CredentialError("CREDENTIALS_KEY 不是合法的 base64");
  }
  if (key.length !== 32) {
    throw new CredentialError("CREDENTIALS_KEY 解码后必须是 32 字节");
  }
  return key;
}
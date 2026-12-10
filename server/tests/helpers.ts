import type { WordDefinition } from "@wordfloat/contracts";
import type { AppConfig } from "../src/config";
import {
  DefinitionProviderError,
  type DefinitionProvider,
} from "../src/modules/ai/definitionProvider";

export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: "test",
    host: "127.0.0.1",
    port: 0,
    databasePath: ":memory:",
    jwtSecret: "test-secret-at-least-16-characters",
    jwtExpiresIn: "1h",
    logLevel: "silent",
    ai: {
      baseUrl: "http://127.0.0.1:9/v1",
      apiKey: "test-key",
      model: "test-model",
      timeoutMs: 1000,
    },
    rateLimit: { max: 1000, windowMs: 60_000 },
    study: { providerMode: "mock", aiTimeoutMs: 5000, reviewSampleRate: 0.1 },
    news: { feeds: [], timeoutMs: 1000, cacheHours: 24, topics: [], sinceDays: 7 },
    admin: { username: null, cookieSecure: false, sessionHours: 8 },
    credentialsKey: "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=",
    ...overrides,
  };
}

/** 可控的假 provider：记录调用次数，可切换成功/失败。 */
export class FakeDefinitionProvider implements DefinitionProvider {
  readonly name = "fake";
  readonly calls: string[] = [];
  failing = false;

  async generate(_userId: number, word: string): Promise<WordDefinition> {
    this.calls.push(word);
    if (this.failing) {
      throw new DefinitionProviderError("模拟 AI 上游故障");
    }
    return {
      word,
      phonetic: `/${word}/`,
      meanings: [
        { partOfSpeech: "n.", translation: `${word} 的中文释义` },
        { partOfSpeech: "v.", translation: `${word} 的动词释义` },
      ],
      examples: [{ en: `This is ${word}.`, zh: `这是 ${word}。` }],
      mnemonic: `记住 ${word}`,
    };
  }
}
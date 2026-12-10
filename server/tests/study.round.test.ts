import type { FastifyInstance } from "fastify";
import type { StudySessionDetail, WordDefinition } from "@wordfloat/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { openDatabase, type DatabaseConnection } from "../src/db/database";
import { MockNewsSource } from "../src/modules/news/mockNewsSource";
import { MockStudyMaterialProvider } from "../src/modules/ai/mockStudyMaterialProvider";
import { MockTranslationGrader } from "../src/modules/ai/mockTranslationGrader";
import { SqliteWordRepository } from "../src/modules/words/wordRepository";
import { FakeDefinitionProvider, testConfig } from "./helpers";

const FIXED_NOW = new Date("2026-12-10T12:00:00.000Z");

let runningApps: FastifyInstance[] = [];

afterEach(async () => {
  await Promise.all(runningApps.map((app) => app.close()));
  runningApps = [];
});

interface StudySetup {
  app: FastifyInstance;
  db: DatabaseConnection;
  token: string;
  userId: number;
  materialProvider: MockStudyMaterialProvider;
}

async function setupStudy(options?: {
  materialProvider?: MockStudyMaterialProvider;
  grader?: MockTranslationGrader;
}): Promise<StudySetup> {
  const db = openDatabase(":memory:");
  const materialProvider = options?.materialProvider ?? new MockStudyMaterialProvider();
  const app = await buildApp({
    config: testConfig(),
    database: db,
    definitionProvider: new FakeDefinitionProvider(),
    newsSource: new MockNewsSource(() => FIXED_NOW),
    studyMaterialProvider: materialProvider,
    translationGrader: options?.grader ?? new MockTranslationGrader(),
    random: () => 0.5,
    now: () => FIXED_NOW,
  });
  runningApps.push(app);

  const register = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: {
      username: "study_user",
      email: "study@example.com",
      password: "password123",
    },
  });
  expect(register.statusCode).toBe(201);
  const body = register.json();
  const userId = body.user.id as number;

  const repo = new SqliteWordRepository(db);
  for (let index = 0; index < 30; index += 1) {
    const word = `term${index}`;
    const definition: WordDefinition = {
      word,
      phonetic: `/${word}/`,
      meanings: [{ partOfSpeech: "n.", translation: `${word} 的释义` }],
      examples: [],
      mnemonic: "",
    };
    repo.insert(
      userId,
      definition,
      word,
      new Date(FIXED_NOW.getTime() + index * 1000).toISOString(),
    );
  }

  return { app, db, token: body.token as string, userId, materialProvider };
}

function auth(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` };
}

async function startSession(app: FastifyInstance, token: string) {
  return app.inject({
    method: "POST",
    url: "/api/study/sessions",
    headers: auth(token),
    payload: {},
  });
}

async function submitAll(
  app: FastifyInstance,
  token: string,
  session: StudySessionDetail,
  textFor: (materialPosition: number) => string,
) {
  return app.inject({
    method: "POST",
    url: `/api/study/sessions/${session.id}/attempts`,
    headers: auth(token),
    payload: {
      translations: session.materials.map((material) => ({
        materialId: material.id,
        text: textFor(material.position),
      })),
    },
  });
}

describe("学习轮次完整流程（mock 新闻 + mock AI）", () => {
  it("两轮全对后 mastered，第三轮因未掌握不足被拒绝", async () => {
    const { app, token } = await setupStudy();

    const firstResponse = await startSession(app, token);
    expect(firstResponse.statusCode).toBe(201);
    const first = firstResponse.json() as StudySessionDetail;
    expect(first.materials).toHaveLength(7);
    expect(first.materials.filter((material) => material.kind === "sentence")).toHaveLength(5);
    expect(first.materials.filter((material) => material.kind === "passage")).toHaveLength(2);
    expect(first.materials.flatMap((material) => material.targetWords)).toHaveLength(20);
    expect(first.materials.every((material) => material.news?.url)).toBe(true);

    const firstAttempt = await submitAll(app, token, first, () => "全部翻译正确");
    expect(firstAttempt.statusCode).toBe(200);
    expect(firstAttempt.json().score).toBe(100);
    expect(firstAttempt.json().newMasteredCount).toBe(0);
    expect(firstAttempt.json().judgments).toHaveLength(20);

    let stats = (await app.inject({
      method: "GET",
      url: "/api/study/stats",
      headers: auth(token),
    })).json();
    expect(stats).toMatchObject({ learningCount: 30, masteredCount: 0, sessionsCompleted: 1 });

    const secondResponse = await startSession(app, token);
    expect(secondResponse.statusCode).toBe(201);
    const second = secondResponse.json() as StudySessionDetail;
    expect(new Set(second.materials.flatMap((material) => material.targetWords))).toEqual(
      new Set(first.materials.flatMap((material) => material.targetWords)),
    );

    const secondAttempt = await submitAll(app, token, second, () => "全部翻译正确");
    expect(secondAttempt.statusCode).toBe(200);
    expect(secondAttempt.json().newMasteredCount).toBe(20);

    stats = (await app.inject({
      method: "GET",
      url: "/api/study/stats",
      headers: auth(token),
    })).json();
    expect(stats).toMatchObject({ learningCount: 10, masteredCount: 20, sessionsCompleted: 2 });

    const masteredList = await app.inject({
      method: "GET",
      url: "/api/words?state=mastered&page=1&size=50",
      headers: auth(token),
    });
    expect(masteredList.json().total).toBe(20);
    const learningList = await app.inject({
      method: "GET",
      url: "/api/words?state=learning&page=1&size=50",
      headers: auth(token),
    });
    expect(learningList.json().total).toBe(10);

    const third = await startSession(app, token);
    expect(third.statusCode).toBe(409);
    expect(third.json().error.code).toBe("STUDY_NOT_READY");
    expect(third.json().error.details.shortfall).toBe(20);
  });

  it("半对会清零；之后仍需连续两次 correct 才能 mastered", async () => {
    const { app, token } = await setupStudy();

    const first = (await startSession(app, token)).json() as StudySessionDetail;
    const partial = await submitAll(app, token, first, () => "译文 [partial]");
    expect(partial.statusCode).toBe(200);
    expect(partial.json().judgments.every((judgment: { verdict: string }) => judgment.verdict === "partial")).toBe(true);
    expect(partial.json().newMasteredCount).toBe(0);

    const second = (await startSession(app, token)).json() as StudySessionDetail;
    const oneCorrect = await submitAll(app, token, second, () => "全部翻译正确");
    expect(oneCorrect.json().newMasteredCount).toBe(0);

    let stats = (await app.inject({
      method: "GET",
      url: "/api/study/stats",
      headers: auth(token),
    })).json();
    expect(stats.masteredCount).toBe(0);

    const third = (await startSession(app, token)).json() as StudySessionDetail;
    const twoCorrect = await submitAll(app, token, third, () => "全部翻译正确");
    expect(twoCorrect.json().newMasteredCount).toBe(20);

    stats = (await app.inject({
      method: "GET",
      url: "/api/study/stats",
      headers: auth(token),
    })).json();
    expect(stats).toMatchObject({ learningCount: 10, masteredCount: 20 });
  });

  it("evidence 不在译文中时判 unverified 且不改变 streak", async () => {
    const { app, token } = await setupStudy();
    const session = (await startSession(app, token)).json() as StudySessionDetail;
    const firstMaterialId = session.materials[0]!.id;

    const response = await submitAll(app, token, session, (position) =>
      position === 0 ? "这篇译文完全正确 [unverified]" : "全部翻译正确",
    );
    expect(response.statusCode).toBe(200);
    const result = response.json();

    const unverified = result.judgments.filter(
      (judgment: { materialId: number }) => judgment.materialId === firstMaterialId,
    );
    expect(unverified).toHaveLength(2);
    for (const judgment of unverified) {
      expect(judgment.verdict).toBe("unverified");
      expect(judgment.verified).toBe(false);
      expect(judgment.streakAfter).toBe(0);
      expect(judgment.stateAfter).toBe("learning");
    }
    expect(result.score).toBe(90);

    const stats = (await app.inject({
      method: "GET",
      url: "/api/study/stats",
      headers: auth(token),
    })).json();
    expect(stats).toMatchObject({ learningCount: 30, masteredCount: 0 });
  });

  it("材料不合格会重试一次，仍不合格则明确报错", async () => {
    const retryProvider = new MockStudyMaterialProvider({ invalidAttempts: 1 });
    const retrySetup = await setupStudy({ materialProvider: retryProvider });
    const retried = await startSession(retrySetup.app, retrySetup.token);
    expect(retried.statusCode).toBe(201);
    expect(retryProvider.calls).toBe(2);

    const invalidProvider = new MockStudyMaterialProvider({ alwaysInvalid: true });
    const invalidSetup = await setupStudy({ materialProvider: invalidProvider });
    const failed = await startSession(invalidSetup.app, invalidSetup.token);
    expect(failed.statusCode).toBe(502);
    expect(failed.json().error.code).toBe("STUDY_MATERIAL_INVALID");
    expect(invalidProvider.calls).toBe(2);
    expect(failed.json().error.details.issues.length).toBeGreaterThan(0);

    const stats = (await invalidSetup.app.inject({
      method: "GET",
      url: "/api/study/stats",
      headers: auth(invalidSetup.token),
    })).json();
    expect(stats.sessionsCompleted).toBe(0);
  });
});
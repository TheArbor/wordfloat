import { z } from "zod";

export const aiProtocolSchema = z.enum(["openai-compatible"]);
export type AiProtocol = z.infer<typeof aiProtocolSchema>;

export const aiProviderStatusSchema = z.enum(["enabled", "disabled"]);
export type AiProviderStatus = z.infer<typeof aiProviderStatusSchema>;

export const aiProviderScopeSchema = z.enum(["platform", "self"]);
export type AiProviderScope = z.infer<typeof aiProviderScopeSchema>;

export const aiModelSchema = z.object({
  id: z.number().int().positive(),
  providerId: z.number().int().positive(),
  modelKey: z.string(),
  displayName: z.string(),
  contextWindow: z.number().int().positive().nullable(),
  enabled: z.boolean(),
  capabilities: z.array(z.string()),
  isPlatformDefault: z.boolean(),
  createdAt: z.string(),
});
export type AiModel = z.infer<typeof aiModelSchema>;

export const aiProviderSchema = z.object({
  id: z.number().int().positive(),
  ownerUserId: z.number().int().positive().nullable(),
  scope: aiProviderScopeSchema,
  name: z.string(),
  protocol: aiProtocolSchema,
  baseUrl: z.string(),
  status: aiProviderStatusSchema,
  /** 只返回末 4 位提示，不返回 Key 或密文 */
  keyHint: z.string(),
  createdAt: z.string(),
  models: z.array(aiModelSchema),
});
export type AiProvider = z.infer<typeof aiProviderSchema>;

export const aiProviderListResponseSchema = z.object({
  items: z.array(aiProviderSchema),
});
export type AiProviderListResponse = z.infer<typeof aiProviderListResponseSchema>;

const providerModelInputSchema = z.object({
  modelKey: z.string().trim().min(1).max(200),
  displayName: z.string().trim().max(200).optional(),
  contextWindow: z.number().int().positive().optional(),
  capabilities: z.array(z.string()).optional(),
});

export const createAiProviderRequestSchema = z.object({
  name: z.string().trim().min(1, "请输入供应商名称").max(80),
  baseUrl: z.string().trim().url("请输入合法的接口地址").max(500),
  apiKey: z.string().min(1, "请输入 API Key").max(4096),
  models: z.array(providerModelInputSchema).max(50).default([]),
});
export type CreateAiProviderRequest = z.infer<typeof createAiProviderRequestSchema>;

export const updateAiProviderRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    baseUrl: z.string().trim().url("请输入合法的接口地址").max(500).optional(),
    apiKey: z.string().min(1).max(4096).optional(),
    status: aiProviderStatusSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "至少提供一个要修改的字段");
export type UpdateAiProviderRequest = z.infer<typeof updateAiProviderRequestSchema>;

export const testAiProviderResponseSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
  latencyMs: z.number().int().min(0),
});
export type TestAiProviderResponse = z.infer<typeof testAiProviderResponseSchema>;

export const importAiModelsResponseSchema = z.object({
  imported: z.array(aiModelSchema),
  skipped: z.number().int().min(0),
});
export type ImportAiModelsResponse = z.infer<typeof importAiModelsResponseSchema>;

export const availableAiModelSchema = aiModelSchema.extend({
  providerName: z.string(),
  providerScope: aiProviderScopeSchema,
  /** 是否是当前用户选中的统一默认模型 */
  isUserDefault: z.boolean(),
});
export type AvailableAiModel = z.infer<typeof availableAiModelSchema>;

export const aiModelsResponseSchema = z.object({
  items: z.array(availableAiModelSchema),
});
export type AiModelsResponse = z.infer<typeof aiModelsResponseSchema>;

export const updateAiSettingsRequestSchema = z.object({
  /** null 表示清除用户默认（之后按分组授权回落） */
  defaultModelId: z.number().int().positive().nullable(),
});
export type UpdateAiSettingsRequest = z.infer<typeof updateAiSettingsRequestSchema>;

export const aiSettingsResponseSchema = z.object({
  defaultModelId: z.number().int().positive().nullable(),
});
export type AiSettingsResponse = z.infer<typeof aiSettingsResponseSchema>;

export const aiConsentResponseSchema = z.object({
  version: z.string(),
  text: z.string(),
  accepted: z.boolean(),
  acceptedAt: z.string().nullable(),
});
export type AiConsentResponse = z.infer<typeof aiConsentResponseSchema>;

export const acceptAiConsentRequestSchema = z.object({
  version: z.string().min(1),
  accepted: z.literal(true),
});
export type AcceptAiConsentRequest = z.infer<typeof acceptAiConsentRequestSchema>;

/* ------------------------------ admin ------------------------------ */

export const adminCreateAiModelRequestSchema = z.object({
  providerId: z.number().int().positive(),
  modelKey: z.string().trim().min(1).max(200),
  displayName: z.string().trim().max(200).optional(),
  contextWindow: z.number().int().positive().optional(),
  capabilities: z.array(z.string()).optional(),
  enabled: z.boolean().optional(),
  isPlatformDefault: z.boolean().optional(),
});
export type AdminCreateAiModelRequest = z.infer<typeof adminCreateAiModelRequestSchema>;

export const adminUpdateAiModelRequestSchema = z
  .object({
    displayName: z.string().trim().min(1).max(200).optional(),
    contextWindow: z.number().int().positive().nullable().optional(),
    enabled: z.boolean().optional(),
    capabilities: z.array(z.string()).optional(),
    isPlatformDefault: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "至少提供一个要修改的字段");
export type AdminUpdateAiModelRequest = z.infer<typeof adminUpdateAiModelRequestSchema>;

export const adminAiModelsResponseSchema = z.object({
  items: z.array(aiModelSchema),
});
export type AdminAiModelsResponse = z.infer<typeof adminAiModelsResponseSchema>;

export const adminUserAiProviderSchema = aiProviderSchema.extend({
  ownerUsername: z.string().nullable(),
  ownerEmail: z.string().nullable(),
});
export type AdminUserAiProvider = z.infer<typeof adminUserAiProviderSchema>;

export const adminUserAiProviderListResponseSchema = z.object({
  items: z.array(adminUserAiProviderSchema),
});
export type AdminUserAiProviderListResponse = z.infer<
  typeof adminUserAiProviderListResponseSchema
>;

export const adminUpdateUserProviderRequestSchema = z.object({
  status: aiProviderStatusSchema,
});
export type AdminUpdateUserProviderRequest = z.infer<
  typeof adminUpdateUserProviderRequestSchema
>;

export const groupModelsResponseSchema = z.object({
  modelIds: z.array(z.number().int().positive()),
});
export type GroupModelsResponse = z.infer<typeof groupModelsResponseSchema>;

export const updateGroupModelsRequestSchema = z.object({
  modelIds: z.array(z.number().int().positive()),
});
export type UpdateGroupModelsRequest = z.infer<typeof updateGroupModelsRequestSchema>;
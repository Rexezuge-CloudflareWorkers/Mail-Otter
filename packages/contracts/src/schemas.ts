import { z } from 'zod';

/**
 * The request and response shapes the SPA and the worker share.
 *
 * Only the endpoints converted so far live here (`docs/agents/contracts-todo.md`
 * lists the rest). The `/user/me` pair is the one the SPA calls through the
 * contract client; the provider callbacks and webhooks are called by providers,
 * never by the SPA, and are here so their validation is one declaration that is
 * also their OpenAPI document.
 */

const nonEmptyStringSchema = (fieldName: string, maxLength: number = 2048) =>
  z
    .string()
    .min(1, `${fieldName} is required.`)
    .max(maxLength, `${fieldName} must be ${maxLength} characters or less.`)
    .refine((value: string): boolean => value.trim().length > 0, `${fieldName} is required.`);

// ─── User ───

const CurrentUserSchema = z.object({
  email: z.string(),
  preferredLanguage: z.string().nullable(),
  limits: z.object({
    maxApplicationsPerUser: z.number(),
    maxContextDocumentsPerApplication: z.number(),
  }),
  aiUsage: z.object({
    estimatedNeurons: z.number(),
    dailyNeuronLimit: z.number(),
    fallbackThreshold: z.number(),
  }),
});

const UpdateCurrentUserBodySchema = z.object({
  preferredLanguage: nonEmptyStringSchema('preferredLanguage', 32),
});

// ─── Provider callbacks ───

const AcceptedSchema = z.object({ message: z.string() });

const OAuth2CallbackQuerySchema = z
  .object({
    code: nonEmptyStringSchema('code', 4096).optional(),
    state: nonEmptyStringSchema('state', 512).optional(),
    error: nonEmptyStringSchema('error', 1024).optional(),
  })
  .refine((input): boolean => Boolean(input.error || (input.code && input.state)), 'OAuth2 callback requires code and state.');

const TokenQuerySchema = z.object({ token: nonEmptyStringSchema('token', 256) });

const GmailWebhookBodySchema = z.object({
  message: z.object({
    data: nonEmptyStringSchema('message.data', 8192),
    messageId: nonEmptyStringSchema('message.messageId', 512).optional(),
    publishTime: nonEmptyStringSchema('message.publishTime', 128).optional(),
  }),
  subscription: nonEmptyStringSchema('subscription', 1024).optional(),
});

const FastmailWebhookBodySchema = z.object({
  emailId: nonEmptyStringSchema('emailId', 512),
  type: nonEmptyStringSchema('type', 64).optional(),
  message: nonEmptyStringSchema('message', 2048).optional(),
});

const OutlookWebhookQuerySchema = z.object({ validationToken: nonEmptyStringSchema('validationToken', 4096).optional() });

const OutlookNotificationSchema = z.object({
  subscriptionId: nonEmptyStringSchema('subscriptionId', 512),
  clientState: nonEmptyStringSchema('clientState', 256).optional(),
  changeType: nonEmptyStringSchema('changeType', 64).optional(),
  lifecycleEvent: nonEmptyStringSchema('lifecycleEvent', 128).optional(),
  resource: nonEmptyStringSchema('resource', 2048).optional(),
  resourceData: z.object({ id: nonEmptyStringSchema('resourceData.id', 1024).optional() }).optional(),
});

const OutlookWebhookBodySchema = z.object({ value: z.array(OutlookNotificationSchema).optional() });

export {
  AcceptedSchema,
  CurrentUserSchema,
  FastmailWebhookBodySchema,
  GmailWebhookBodySchema,
  OAuth2CallbackQuerySchema,
  OutlookWebhookBodySchema,
  OutlookWebhookQuerySchema,
  TokenQuerySchema,
  UpdateCurrentUserBodySchema,
};

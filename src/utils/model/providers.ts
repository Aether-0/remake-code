import type { AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS } from '../../services/analytics/index.js'
import { isModelAlias } from './aliases.js'
import { isEnvTruthy } from '../envUtils.js'
import { getSettings_DEPRECATED } from '../settings/settings.js'

export type AnthropicAPIProvider =
  | 'firstParty'
  | 'bedrock'
  | 'vertex'
  | 'foundry'

export type OpenAICompatibleProvider = 'openai' | 'gemini'

export type APIProvider = AnthropicAPIProvider | OpenAICompatibleProvider
export type ProviderPreference = APIProvider

export const PROVIDER_SELECTION_ENV_VARS = [
  'CLAUDE_CODE_USE_OPENAI',
  'CLAUDE_CODE_USE_GEMINI',
  'CLAUDE_CODE_USE_BEDROCK',
  'CLAUDE_CODE_USE_VERTEX',
  'CLAUDE_CODE_USE_FOUNDRY',
] as const

export type ProviderModelPreset = {
  value: string
  label: string
  description: string
  features?: string[]
}

export function isAnthropicAPIProvider(
  provider: APIProvider,
): provider is AnthropicAPIProvider {
  return (
    provider === 'firstParty' ||
    provider === 'bedrock' ||
    provider === 'vertex' ||
    provider === 'foundry'
  )
}

export function isOpenAICompatibleProvider(
  provider: APIProvider,
): provider is OpenAICompatibleProvider {
  return provider === 'openai' || provider === 'gemini'
}

export function normalizeAPIProvider(
  value: string | null | undefined,
): APIProvider | undefined {
  const normalized = value?.trim().toLowerCase()
  switch (normalized) {
    case undefined:
    case '':
      return undefined
    case 'anthropic':
    case 'claude':
    case 'firstparty':
    case 'first-party':
    case 'default':
      return 'firstParty'
    case 'bedrock':
    case 'aws':
    case 'aws-bedrock':
      return 'bedrock'
    case 'vertex':
    case 'vertex-ai':
    case 'google-vertex':
      return 'vertex'
    case 'foundry':
    case 'azure':
    case 'azure-foundry':
      return 'foundry'
    case 'openai':
      return 'openai'
    case 'gemini':
    case 'google':
      return 'gemini'
    default:
      return undefined
  }
}

export function getAPIProviderLabel(provider: APIProvider): string {
  switch (provider) {
    case 'firstParty':
      return 'Anthropic'
    case 'bedrock':
      return 'AWS Bedrock'
    case 'vertex':
      return 'Google Vertex AI'
    case 'foundry':
      return 'Microsoft Foundry'
    case 'openai':
      return 'OpenAI'
    case 'gemini':
      return 'Gemini'
  }
}

type ModelProviderSignature =
  | 'anthropicFamily'
  | 'openai'
  | 'gemini'
  | 'github'
  | 'unknown'

function normalizeModelForProviderDetection(model: string): string {
  return model.trim().toLowerCase().replace(/\[(1|2)m\]$/gi, '').trim()
}

function getModelProviderSignature(model: string): ModelProviderSignature {
  const normalized = normalizeModelForProviderDetection(model)
  if (!normalized || isModelAlias(normalized)) {
    return 'unknown'
  }

  if (normalized.includes('/')) {
    return 'github'
  }
  if (normalized.includes('gemini')) {
    return 'gemini'
  }
  if (
    normalized.startsWith('gpt-') ||
    normalized.startsWith('o1') ||
    normalized.startsWith('o3') ||
    normalized.startsWith('o4') ||
    normalized.includes('codex')
  ) {
    return 'openai'
  }
  if (
    normalized.startsWith('claude') ||
    normalized.includes('sonnet') ||
    normalized.includes('opus') ||
    normalized.includes('haiku')
  ) {
    return 'anthropicFamily'
  }
  return 'unknown'
}

export function isModelCompatibleWithProvider(
  model: string,
  provider: APIProvider,
): boolean {
  const signature = getModelProviderSignature(model)

  switch (provider) {
    case 'firstParty':
    case 'bedrock':
    case 'vertex':
    case 'foundry':
      return (
        signature !== 'openai' &&
        signature !== 'gemini' &&
        signature !== 'github'
      )
    case 'openai':
      return (
        signature !== 'anthropicFamily' &&
        signature !== 'gemini' &&
        signature !== 'github'
      )
    case 'gemini':
      return (
        signature !== 'anthropicFamily' &&
        signature !== 'openai' &&
        signature !== 'github'
      )
  }
}

function getEnvSelectedAPIProvider(): APIProvider | undefined {
  return isEnvTruthy(process.env.CLAUDE_CODE_USE_OPENAI)
    ? 'openai'
    : isEnvTruthy(process.env.CLAUDE_CODE_USE_GEMINI)
      ? 'gemini'
      : isEnvTruthy(process.env.CLAUDE_CODE_USE_BEDROCK)
          ? 'bedrock'
          : isEnvTruthy(process.env.CLAUDE_CODE_USE_VERTEX)
            ? 'vertex'
            : isEnvTruthy(process.env.CLAUDE_CODE_USE_FOUNDRY)
              ? 'foundry'
              : undefined
}

export function getConfiguredAPIProviderSetting(): APIProvider | undefined {
  return normalizeAPIProvider(getSettings_DEPRECATED()?.apiProvider)
}

export function getAPIProvider(): APIProvider {
  return getEnvSelectedAPIProvider() ?? getConfiguredAPIProviderSetting() ?? 'firstParty'
}

export function getProviderSelectionEnvVars(
  provider: APIProvider,
): Record<(typeof PROVIDER_SELECTION_ENV_VARS)[number], string | undefined> {
  const updates = Object.fromEntries(
    PROVIDER_SELECTION_ENV_VARS.map(key => [key, undefined]),
  ) as Record<(typeof PROVIDER_SELECTION_ENV_VARS)[number], string | undefined>

  switch (provider) {
    case 'openai':
      updates.CLAUDE_CODE_USE_OPENAI = '1'
      break
    case 'gemini':
      updates.CLAUDE_CODE_USE_GEMINI = '1'
      break
    case 'bedrock':
      updates.CLAUDE_CODE_USE_BEDROCK = '1'
      break
    case 'vertex':
      updates.CLAUDE_CODE_USE_VERTEX = '1'
      break
    case 'foundry':
      updates.CLAUDE_CODE_USE_FOUNDRY = '1'
      break
    case 'firstParty':
      break
  }

  return updates
}

export function applyAPIProviderSelectionToProcessEnv(
  provider: APIProvider,
): void {
  const updates = getProviderSelectionEnvVars(provider)
  for (const key of PROVIDER_SELECTION_ENV_VARS) {
    const value = updates[key]
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }
}

export function getNonAnthropicProviderLabel(
  provider: OpenAICompatibleProvider,
): string {
  return getAPIProviderLabel(provider)
}

export function getDefaultProviderModel(provider: APIProvider): string | null {
  switch (provider) {
    case 'openai':
      return process.env.OPENAI_MODEL || 'gpt-5.2-codex'
    case 'gemini':
      return (
        process.env.GEMINI_MODEL ||
        process.env.GOOGLE_MODEL ||
        'gemini-2.5-pro'
      )
    default:
      return null
  }
}

export function getDefaultProviderFastModel(
  provider: APIProvider,
): string | null {
  switch (provider) {
    case 'openai':
      return process.env.OPENAI_SMALL_FAST_MODEL || 'gpt-5-mini'
    case 'gemini':
      return (
        process.env.GEMINI_SMALL_FAST_MODEL ||
        process.env.GOOGLE_SMALL_FAST_MODEL ||
        'gemini-2.5-flash'
      )
    default:
      return null
  }
}

export function getProviderModelEnvOverride(
  provider: APIProvider,
): string | undefined {
  switch (provider) {
    case 'openai':
      return process.env.OPENAI_MODEL
    case 'gemini':
      return process.env.GEMINI_MODEL || process.env.GOOGLE_MODEL
    default:
      return process.env.ANTHROPIC_MODEL
  }
}

export function getProviderApiKey(
  provider: OpenAICompatibleProvider,
  override?: string,
): string | undefined {
  if (override) {
    return override
  }
  switch (provider) {
    case 'openai':
      return process.env.OPENAI_API_KEY
    case 'gemini':
      return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY
  }
}

export function getProviderBaseUrl(provider: OpenAICompatibleProvider): string {
  switch (provider) {
    case 'openai':
      return process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1'
    case 'gemini':
      return (
        process.env.GEMINI_BASE_URL ||
        'https://generativelanguage.googleapis.com/v1beta/openai'
      )
  }
}

export function getProviderEnvHints(
  provider: OpenAICompatibleProvider,
): {
  selectionFlag: string
  apiKeyEnv: string[]
  modelEnv: string[]
} {
  switch (provider) {
    case 'openai':
      return {
        selectionFlag: '/provider openai (or CLAUDE_CODE_USE_OPENAI=1)',
        apiKeyEnv: ['OPENAI_API_KEY'],
        modelEnv: ['OPENAI_MODEL'],
      }
    case 'gemini':
      return {
        selectionFlag: '/provider gemini (or CLAUDE_CODE_USE_GEMINI=1)',
        apiKeyEnv: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
        modelEnv: ['GEMINI_MODEL', 'GOOGLE_MODEL'],
      }
  }
}

export function getProviderModelPresets(
  provider: OpenAICompatibleProvider,
): ProviderModelPreset[] {
  switch (provider) {
    case 'openai':
      return [
        {
          value: 'gpt-5.2-codex',
          label: 'GPT-5.2-Codex',
          description:
            'Best OpenAI coding model here; strongest default for agentic coding',
          features: ['coding', 'tools', 'Responses API', 'recommended'],
        },
        {
          value: 'gpt-5.2',
          label: 'GPT-5.2',
          description: 'Latest OpenAI general-purpose flagship for hard tasks',
          features: ['general', 'reasoning', 'tools', 'Responses API'],
        },
        {
          value: 'gpt-5.2-pro',
          label: 'GPT-5.2 Pro',
          description: 'Higher-compute OpenAI model for the toughest problems',
          features: ['hardest tasks', 'higher compute', 'Responses API'],
        },
        {
          value: 'gpt-5-codex',
          label: 'GPT-5-Codex',
          description: 'Older Codex-grade coding model (Responses API)',
          features: ['coding', 'tools', 'Responses API', 'legacy'],
        },
        {
          value: 'gpt-5.1',
          label: 'GPT-5.1',
          description: 'Earlier GPT-5 family flagship for compatibility',
          features: ['general', 'reasoning', 'compatibility'],
        },
        {
          value: 'gpt-4.1',
          label: 'GPT-4.1',
          description: 'Broadly compatible OpenAI model',
          features: ['general', 'compatibility', 'chat-completions path'],
        },
        {
          value: 'gpt-5-mini',
          label: 'GPT-5 Mini',
          description: 'Fast lower-cost GPT-5 family model',
          features: ['fast', 'lower cost'],
        },
      ]
    case 'gemini':
      return [
        {
          value: 'gemini-3-pro-preview',
          label: 'Gemini 3 Pro Preview',
          description: 'Largest Gemini coding/reasoning option, but preview-only',
          features: ['preview', 'coding', 'reasoning', 'multimodal'],
        },
        {
          value: 'gemini-2.5-pro',
          label: 'Gemini 2.5 Pro',
          description: 'Best stable Gemini reasoning model',
          features: ['stable', 'reasoning', 'coding', 'multimodal'],
        },
        {
          value: 'gemini-2.5-flash',
          label: 'Gemini 2.5 Flash',
          description: 'Fast Gemini model for cheaper, quicker turns',
          features: ['fast', 'lower cost', 'agentic'],
        },
      ]
  }
}

export function isThirdPartyAPIProvider(provider: APIProvider): boolean {
  return provider !== 'firstParty'
}

export function getAPIProviderForStatsig(): AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS {
  return getAPIProvider() as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS
}

/**
 * Check if ANTHROPIC_BASE_URL is a first-party Anthropic API URL.
 * Returns true if not set (default API) or points to api.anthropic.com
 * (or api-staging.anthropic.com for ant users).
 */
export function isFirstPartyAnthropicBaseUrl(): boolean {
  const baseUrl = process.env.ANTHROPIC_BASE_URL
  if (!baseUrl) {
    return true
  }
  try {
    const host = new URL(baseUrl).host
    const allowedHosts = ['api.anthropic.com']
    if (process.env.USER_TYPE === 'ant') {
      allowedHosts.push('api-staging.anthropic.com')
    }
    return allowedHosts.includes(host)
  } catch {
    return false
  }
}

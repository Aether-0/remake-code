import type { LocalCommandCall } from '../../types/command.js'
import { getMainLoopModel } from '../../utils/model/model.js'
import {
  type APIProvider,
  PROVIDER_SELECTION_ENV_VARS,
  applyAPIProviderSelectionToProcessEnv,
  getAPIProvider,
  getAPIProviderLabel,
  getConfiguredAPIProviderSetting,
  getProviderApiKey,
  getProviderEnvHints,
  isModelCompatibleWithProvider,
  isOpenAICompatibleProvider,
  normalizeAPIProvider,
} from '../../utils/model/providers.js'
import {
  getProviderEnvFilePath,
  hasProviderEnvFile,
  updateProviderEnvFile,
} from '../../utils/providerEnvFile.js'
import {
  getSettingsForSource,
  updateSettingsForSource,
} from '../../utils/settings/settings.js'

function removeProviderSelectionEnv(
  env: Record<string, string> | undefined,
): Record<string, string> | undefined {
  if (!env) {
    return undefined
  }

  const next = { ...env }
  for (const key of PROVIDER_SELECTION_ENV_VARS) {
    delete next[key]
  }

  return Object.keys(next).length > 0 ? next : undefined
}

function getPreferredApiKeyEnvVar(provider: APIProvider): string | null {
  switch (provider) {
    case 'firstParty':
      return 'ANTHROPIC_API_KEY'
    case 'openai':
      return 'OPENAI_API_KEY'
    case 'gemini':
      return 'GEMINI_API_KEY'
    case 'foundry':
      return 'ANTHROPIC_FOUNDRY_API_KEY'
    case 'bedrock':
    case 'vertex':
      return null
  }
}

function clearProcessEnv(keys: string[]): void {
  for (const key of keys) {
    delete process.env[key]
  }
}

async function getCredentialStatus(provider: APIProvider): Promise<string> {
  if (isOpenAICompatibleProvider(provider)) {
    const configured = Boolean(getProviderApiKey(provider))
    const hints = getProviderEnvHints(provider)
    return configured ? 'configured' : `missing (${hints.apiKeyEnv.join(' or ')})`
  }

  const envVar = getPreferredApiKeyEnvVar(provider)
  return envVar && process.env[envVar]
    ? 'configured'
    : `missing (${envVar ?? 'OAuth / cloud auth'})`
}

async function renderProviderStatus(): Promise<string> {
  const currentProvider = getAPIProvider()
  const configuredProvider = getConfiguredAPIProviderSetting()
  const savedModel = getSettingsForSource('userSettings')?.model
  const lines = [
    `Current provider: ${getAPIProviderLabel(currentProvider)}`,
    `Current model: ${getMainLoopModel()}`,
    `Persistent provider: ${configuredProvider ? getAPIProviderLabel(configuredProvider) : 'not set (using environment/default)'}`,
    `Provider env file: ${getProviderEnvFilePath()}${hasProviderEnvFile() ? '' : ' (not created yet)'}`,
    '',
    'Configured credentials:',
  ]

  for (const provider of [
    'firstParty',
    'openai',
    'gemini',
  ] as const satisfies APIProvider[]) {
    const label = getAPIProviderLabel(provider)
    lines.push(`- ${label}: ${await getCredentialStatus(provider)}`)
  }

  if (
    typeof savedModel === 'string' &&
    !isModelCompatibleWithProvider(savedModel, currentProvider)
  ) {
    lines.push(
      '',
      `Saved model ignored: ${savedModel}`,
      `Use /model to pick a model for ${getAPIProviderLabel(currentProvider)} or /models to inspect options.`,
    )
  }

  lines.push(
    '',
    'Quick actions:',
    '- /provider openai',
    '- /provider gemini',
    '- /provider anthropic',
    '- /provider setup openai <api-key>',
    '- /provider setup gemini <api-key>',
    '- /provider key gemini <api-key>',
    '- /models',
    '- /models all',
  )

  return lines.join('\n')
}

async function resolveProviderModelSelection(
  _provider: APIProvider,
  model?: string,
): Promise<string | undefined> {
  return model
}

async function setProviderPreference(
  provider: APIProvider,
  context: Parameters<LocalCommandCall>[1],
  model?: string,
): Promise<string> {
  const previousProvider = getAPIProvider()
  const previousEnv = getSettingsForSource('userSettings')?.env
  const cleanedEnv = removeProviderSelectionEnv(previousEnv)
  const resolvedModel = await resolveProviderModelSelection(provider, model)

  updateSettingsForSource('userSettings', {
    apiProvider: provider,
    env: cleanedEnv,
    ...(resolvedModel !== undefined
      ? { model: resolvedModel }
      : previousProvider !== provider
        ? { model: undefined }
        : {}),
  })

  updateProviderEnvFile(
    Object.fromEntries(PROVIDER_SELECTION_ENV_VARS.map(key => [key, undefined])),
  )
  applyAPIProviderSelectionToProcessEnv(provider)

  context.setAppState(prev => ({
    ...prev,
    mainLoopModel:
      resolvedModel !== undefined
        ? resolvedModel
        : previousProvider !== provider
          ? null
          : prev.mainLoopModel,
    mainLoopModelForSession: null,
  }))
  context.onChangeAPIKey()

  const suffix = resolvedModel ? ` with model ${resolvedModel}` : ''
  return `Provider set to ${getAPIProviderLabel(provider)}${suffix}. Run /models to inspect available models and features.`
}

function setProviderKey(provider: APIProvider, value: string): string {
  const envVar = getPreferredApiKeyEnvVar(provider)
  if (!envVar) {
    return `Provider ${getAPIProviderLabel(provider)} does not use a direct API key in this flow.`
  }

  const aliases = isOpenAICompatibleProvider(provider)
    ? getProviderEnvHints(provider).apiKeyEnv
    : [envVar]
  const updates = Object.fromEntries(aliases.map(key => [key, undefined]))
  updates[envVar] = value

  const path = updateProviderEnvFile(updates)
  clearProcessEnv(aliases)
  process.env[envVar] = value

  return `Saved ${envVar} to ${path}.`
}

function clearProviderKey(provider: APIProvider): string {
  const envVar = getPreferredApiKeyEnvVar(provider)
  if (!envVar) {
    return `Provider ${getAPIProviderLabel(provider)} does not use a direct API key in this flow.`
  }

  const aliases = isOpenAICompatibleProvider(provider)
    ? getProviderEnvHints(provider).apiKeyEnv
    : [envVar]
  updateProviderEnvFile(Object.fromEntries(aliases.map(key => [key, undefined])))
  clearProcessEnv(aliases)

  return `Cleared saved credentials for ${getAPIProviderLabel(provider)}.`
}

export const call: LocalCommandCall = async (args, context) => {
  const trimmed = args.trim()
  if (!trimmed || trimmed === 'status' || trimmed === 'list') {
    return { type: 'text', value: await renderProviderStatus() }
  }

  if (trimmed === 'env') {
    return {
      type: 'text',
      value: [
        `Provider env file: ${getProviderEnvFilePath()}`,
        'This file is loaded automatically on startup.',
        'Put keys here once instead of exporting them in every shell.',
      ].join('\n'),
    }
  }

  const parts = trimmed.split(/\s+/)
  const command = parts[0]?.toLowerCase()

  if (command === 'setup') {
    const provider = normalizeAPIProvider(parts[1])
    const apiKey = parts[2]
    const model = parts[3]
    if (!provider || !apiKey) {
      return {
        type: 'text',
        value:
          'Usage: /provider setup <openai|gemini|anthropic> <api-key> [model]',
      }
    }

    const keyMessage = setProviderKey(provider, apiKey)
    const providerMessage = await setProviderPreference(provider, context, model)
    return {
      type: 'text',
      value: `${providerMessage}\n${keyMessage}`,
    }
  }

  if (command === 'key') {
    const provider = normalizeAPIProvider(parts[1])
    const apiKey = parts[2]
    if (!provider || !apiKey) {
      return {
        type: 'text',
        value:
          'Usage: /provider key <openai|gemini|anthropic> <api-key>',
      }
    }

    const message = setProviderKey(provider, apiKey)
    context.onChangeAPIKey()
    return { type: 'text', value: message }
  }

  if (command === 'clear-key') {
    const provider = normalizeAPIProvider(parts[1])
    if (!provider) {
      return {
        type: 'text',
        value:
          'Usage: /provider clear-key <openai|gemini|anthropic>',
      }
    }

    const message = clearProviderKey(provider)
    context.onChangeAPIKey()
    return { type: 'text', value: message }
  }

  if (command === 'login') {
    return {
      type: 'text',
      value:
        'Provider login shortcuts are not used for OpenAI or Gemini. Use /provider setup openai <api-key> [model] or /provider setup gemini <api-key> [model].',
    }
  }

  const provider = normalizeAPIProvider(command)
  if (!provider) {
    return {
      type: 'text',
      value:
        'Unknown provider. Use /provider, /provider openai, /provider gemini, /provider anthropic, or /provider setup <provider> <key>.',
    }
  }

  return {
    type: 'text',
    value: await setProviderPreference(provider, context),
  }
}

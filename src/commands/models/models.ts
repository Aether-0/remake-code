import type { LocalCommandCall } from '../../types/command.js'
import { getMainLoopModel } from '../../utils/model/model.js'
import { getProviderCatalog } from '../../utils/model/providerCatalog.js'
import {
  type APIProvider,
  getAPIProvider,
  getAPIProviderLabel,
  getDefaultProviderFastModel,
  getDefaultProviderModel,
  getProviderApiKey,
  getProviderEnvHints,
  isOpenAICompatibleProvider,
  normalizeAPIProvider,
} from '../../utils/model/providers.js'

const ALL_PROVIDERS: APIProvider[] = [
  'firstParty',
  'openai',
  'gemini',
  'bedrock',
  'vertex',
  'foundry',
]

async function renderProviderCatalog(
  provider: APIProvider,
  currentProvider: APIProvider,
): Promise<string> {
  const staticCatalog = getProviderCatalog(provider)
  const catalog = staticCatalog
  const activeModel =
    provider === currentProvider ? getMainLoopModel() : undefined
  const activeModelInCatalog =
    activeModel && catalog.entries.some(entry => entry.value === activeModel)
      ? activeModel
      : undefined
  const defaultModel =
    activeModelInCatalog ??
    getDefaultProviderModel(provider) ??
    catalog.defaultModel
  const fastModel = getDefaultProviderFastModel(provider) ?? catalog.fastModel
  const lines = [
    `${catalog.label}${provider === currentProvider ? ' (current)' : ''}`,
    `default: ${defaultModel}${fastModel ? ` | fast: ${fastModel}` : ''}`,
  ]

  if (isOpenAICompatibleProvider(provider)) {
    const configured = Boolean(getProviderApiKey(provider))
    const hints = getProviderEnvHints(provider)
    const credentialLine = configured
      ? 'credentials: configured'
      : `credentials: missing (${hints.apiKeyEnv.join(' or ')})`

    lines.push(credentialLine, `switch with: ${hints.selectionFlag}`)
  }

  for (const entry of catalog.entries) {
    const featureTags = [...entry.features]
    if (entry.value === defaultModel) {
      featureTags.unshift('default')
    }
    if (fastModel && entry.value === fastModel) {
      featureTags.unshift('fast')
    }
    const features = [...new Set(featureTags)]

    const featureSuffix =
      features.length > 0 ? ` [${features.join(', ')}]` : ''
    lines.push(
      `- ${entry.label} (${entry.value}): ${entry.description}${featureSuffix}`,
    )
  }

  return lines.join('\n')
}

export const call: LocalCommandCall = async args => {
  const trimmed = args.trim().toLowerCase()
  const currentProvider = getAPIProvider()

  if (trimmed === '' || trimmed === 'current') {
    return {
      type: 'text',
      value: [
        `Current provider: ${getAPIProviderLabel(currentProvider)}`,
        `Current model: ${getMainLoopModel()}`,
        '',
        await renderProviderCatalog(currentProvider, currentProvider),
      ].join('\n'),
    }
  }

  if (trimmed === 'all') {
    const catalogs = await Promise.all(
      ALL_PROVIDERS.map(provider => renderProviderCatalog(provider, currentProvider)),
    )
    return {
      type: 'text',
      value: catalogs.join('\n\n'),
    }
  }

  const provider = normalizeAPIProvider(trimmed)
  if (!provider) {
    return {
      type: 'text',
      value:
        'Unknown provider. Use /models, /models all, or /models <anthropic|openai|gemini|bedrock|vertex|foundry>.',
    }
  }

  return {
    type: 'text',
    value: await renderProviderCatalog(provider, currentProvider),
  }
}

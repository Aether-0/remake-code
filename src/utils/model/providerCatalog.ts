import { isFastModeSupportedByModel } from '../fastMode.js'
import { modelSupportsEffort, modelSupportsMaxEffort } from '../effort.js'
import {
  getDefaultMainLoopModel,
  parseUserSpecifiedModel,
} from './model.js'
import { getModelOptions } from './modelOptions.js'
import {
  type APIProvider,
  getAPIProviderLabel,
  getDefaultProviderFastModel,
  getDefaultProviderModel,
  getProviderModelPresets,
  isOpenAICompatibleProvider,
} from './providers.js'

export type ModelCatalogEntry = {
  value: string
  label: string
  description: string
  features: string[]
}

export type ProviderCatalog = {
  provider: APIProvider
  label: string
  defaultModel: string
  fastModel?: string
  entries: ModelCatalogEntry[]
}

export function getProviderCatalog(provider: APIProvider): ProviderCatalog {
  const defaultModel =
    getDefaultProviderModel(provider) ?? getDefaultMainLoopModel()
  const fastModel = getDefaultProviderFastModel(provider) ?? undefined

  if (isOpenAICompatibleProvider(provider)) {
    return {
      provider,
      label: getAPIProviderLabel(provider),
      defaultModel,
      fastModel,
      entries: getProviderModelPresets(provider).map(preset => ({
        value: preset.value,
        label: preset.label,
        description: preset.description,
        features: preset.features ?? [],
      })),
    }
  }

  const seen = new Set<string>()
  const entries: ModelCatalogEntry[] = []
  for (const option of getModelOptions(false)) {
    if (option.value === null) {
      continue
    }
    if (seen.has(option.value)) {
      continue
    }
    seen.add(option.value)

    const resolved = parseUserSpecifiedModel(option.value)
    const features: string[] = []
    if (modelSupportsEffort(resolved)) {
      features.push('effort')
    }
    if (modelSupportsMaxEffort(resolved)) {
      features.push('max effort')
    }
    if (isFastModeSupportedByModel(option.value)) {
      features.push('fast mode')
    }

    entries.push({
      value: option.value,
      label: option.label,
      description: option.description,
      features,
    })
  }

  return {
    provider,
    label: getAPIProviderLabel(provider),
    defaultModel,
    fastModel,
    entries,
  }
}

import { CLAUDE_OPUS_4_6_CONFIG } from '../model/configs.js'
import {
  getAPIProvider,
  getDefaultProviderModel,
  isAnthropicAPIProvider,
} from '../model/providers.js'

// @[MODEL LAUNCH]: Update the fallback model below.
// When the user has never set teammateDefaultModel in /config, new teammates
// use Opus 4.6. Must be provider-aware so Bedrock/Vertex/Foundry customers get
// the correct model ID.
export function getHardcodedTeammateModelFallback(): string {
  const provider = getAPIProvider()
  if (!isAnthropicAPIProvider(provider)) {
    return getDefaultProviderModel(provider) || CLAUDE_OPUS_4_6_CONFIG.firstParty
  }
  return CLAUDE_OPUS_4_6_CONFIG[provider]
}

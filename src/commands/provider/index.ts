import type { Command } from '../../commands.js'
import { shouldInferenceConfigCommandBeImmediate } from '../../utils/immediateCommand.js'
import { getAPIProviderLabel, getAPIProvider } from '../../utils/model/providers.js'

const provider = {
  type: 'local',
  name: 'provider',
  aliases: ['providers'],
  description: `Configure the API provider and persistent provider keys (currently ${getAPIProviderLabel(getAPIProvider())})`,
  argumentHint: '[status|openai|gemini|anthropic|setup|key|clear-key|env]',
  supportsNonInteractive: true,
  isSensitive: true,
  get immediate() {
    return shouldInferenceConfigCommandBeImmediate()
  },
  load: () => import('./provider.js'),
} satisfies Command

export default provider

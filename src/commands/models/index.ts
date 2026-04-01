import type { Command } from '../../commands.js'
import { shouldInferenceConfigCommandBeImmediate } from '../../utils/immediateCommand.js'

const models = {
  type: 'local',
  name: 'models',
  description: 'List available models and feature notes for the current provider',
  argumentHint: '[provider|all]',
  supportsNonInteractive: true,
  get immediate() {
    return shouldInferenceConfigCommandBeImmediate()
  },
  load: () => import('./models.js'),
} satisfies Command

export default models

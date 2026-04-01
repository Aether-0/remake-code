import type { Command } from '../../commands.js'

const help = {
  type: 'local-jsx',
  name: 'help',
  description: 'Show help, available commands, and cyber-security workflows',
  load: () => import('./help.js'),
} satisfies Command

export default help

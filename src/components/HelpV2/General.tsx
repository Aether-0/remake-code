import * as React from 'react'
import { Box, Text } from '../../ink.js'
import { PromptInputHelpMenu } from '../PromptInput/PromptInputHelpMenu.js'

export function General(): React.ReactNode {
  return (
    <Box flexDirection="column" paddingY={1} gap={1}>
      <Box>
        <Text>
          remake-code understands your codebase, makes edits with your
          permission, executes commands, and now exposes security-first
          workflows for authorized review, recon, and hardening directly from
          the terminal.
        </Text>
      </Box>

      <Box>
        <Text dimColor>
          All existing commands still work. The cyber workflows are additive,
          not a replacement for the default command catalog.
        </Text>
      </Box>

      <Box flexDirection="column">
        <Box>
          <Text bold>Shortcuts</Text>
        </Box>
        <PromptInputHelpMenu gap={2} fixedWidth />
      </Box>
    </Box>
  )
}

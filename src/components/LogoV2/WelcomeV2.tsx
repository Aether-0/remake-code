import React from 'react'
import { Box, Text } from '../../ink.js'
import { Clawd } from './Clawd.js'

const WELCOME_V2_WIDTH = 58
const RULE = '…'.repeat(WELCOME_V2_WIDTH)

export function WelcomeV2() {
  return (
    <Box width={WELCOME_V2_WIDTH} flexDirection="column">
      <Text>
        <Text color="startupAccent">
          Welcome to remake-code // operator console
        </Text>{' '}
        <Text dimColor>v{MACRO.VERSION}</Text>
      </Text>
      <Text dimColor>{RULE}</Text>
      <Text>{' '}</Text>
      <Box justifyContent="center">
        <Clawd />
      </Box>
      <Box justifyContent="center">
        <Text bold>Authorized security workspace ready.</Text>
      </Box>
      <Box justifyContent="center">
        <Text dimColor>Code, recon, reporting, remediation.</Text>
      </Box>
      <Box justifyContent="center">
        <Text dimColor>Stay in scope. Log everything. Move deliberately.</Text>
      </Box>
    </Box>
  )
}

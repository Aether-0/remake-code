import * as React from 'react'
import { Box, Text } from '../../ink.js'

export function Cyber(): React.ReactNode {
  return (
    <Box flexDirection="column" paddingY={1} gap={1}>
      <Box>
        <Text>
          remake-code keeps the full command set, and adds security-first
          workflows for authorized recon, threat modeling, hardening, and
          reporting.
        </Text>
      </Box>

      <Box flexDirection="column">
        <Box>
          <Text bold>Cyber workflows</Text>
        </Box>
        <Text>
          <Text color="startupAccent">/cyber</Text> General security copilot
          for triage and workflow selection
        </Text>
        <Text>
          <Text color="startupAccent">/recon</Text> Build an authorized recon
          plan and asset map
        </Text>
        <Text>
          <Text color="startupAccent">/threat-model</Text> Map trust
          boundaries, abuse paths, and mitigations
        </Text>
        <Text>
          <Text color="startupAccent">/pentest-checklist</Text> Generate a
          structured web/API checklist from scope or repo context
        </Text>
        <Text>
          <Text color="startupAccent">/security-review</Text> Review the
          pending branch for high-confidence security issues
        </Text>
        <Text>
          <Text color="startupAccent">/finding-report</Text> Draft a clean
          finding report from validated evidence
        </Text>
        <Text>
          <Text color="startupAccent">/harden</Text> Build a secure-defaults
          hardening plan
        </Text>
      </Box>

      <Box flexDirection="column">
        <Box>
          <Text bold>Still available</Text>
        </Box>
        <Text>
          All standard commands remain enabled: <Text color="startupAccent">
            /model
          </Text>{' '}
          <Text color="startupAccent">/provider</Text>{' '}
          <Text color="startupAccent">/plan</Text>{' '}
          <Text color="startupAccent">/files</Text>{' '}
          <Text color="startupAccent">/review</Text>{' '}
          <Text color="startupAccent">/mcp</Text>{' '}
          <Text color="startupAccent">/help</Text> and the rest of the default
          catalog.
        </Text>
      </Box>
    </Box>
  )
}

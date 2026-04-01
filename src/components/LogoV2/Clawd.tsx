import * as React from 'react'
import { Box, Text } from '../../ink.js'
import { env } from '../../utils/env.js'

export type ClawdPose =
  | 'default'
  | 'arms-up'
  | 'look-left'
  | 'look-right'

type Props = {
  pose?: ClawdPose
}

type SpyPose = {
  hat: string
  goggles: string
  coat: string
}

// Compact field-agent badge. Width stays fixed at 9 cols so the existing
// startup layouts and click animations do not shift.
const POSES: Record<ClawdPose, SpyPose> = {
  default: {
    hat: ' ▄▄▀▀▀▄▄ ',
    goggles: '▀▄▀',
    coat: ' ▜█▄▄▄█▛ ',
  },
  'look-left': {
    hat: ' ▄▄▀▀▀▄▄ ',
    goggles: '▄▀▀',
    coat: ' ▜█▄▄▄█▛ ',
  },
  'look-right': {
    hat: ' ▄▄▀▀▀▄▄ ',
    goggles: '▀▀▄',
    coat: ' ▜█▄▄▄█▛ ',
  },
  'arms-up': {
    hat: '▗▄▀▀▀▀▀▄▖',
    goggles: '▀▄▀',
    coat: ' ▝█▄▄▄█▘ ',
  },
}

function SpyFace({ goggles }: { goggles: string }) {
  const isAppleTerminal = env.terminal === 'Apple_Terminal'

  return (
    <Text>
      <Text color="clawd_body">▐█ </Text>
      {isAppleTerminal ? (
        <Text color="clawd_body">{goggles}</Text>
      ) : (
        <Text color="clawd_background" backgroundColor="clawd_body">
          {goggles}
        </Text>
      )}
      <Text color="clawd_body"> █▌</Text>
    </Text>
  )
}

export function Clawd({ pose = 'default' }: Props) {
  const sprite = POSES[pose]

  return (
    <Box flexDirection="column">
      <Text color="clawd_body">{sprite.hat}</Text>
      <SpyFace goggles={sprite.goggles} />
      <Text color="clawd_body">{sprite.coat}</Text>
    </Box>
  )
}

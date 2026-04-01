import { dirname, join } from 'path'
import { logForDebugging } from './debug.js'
import { getClaudeConfigHomeDir } from './envUtils.js'
import { writeFileSyncAndFlush_DEPRECATED } from './file.js'
import { readFileSync } from './fileRead.js'
import { getFsImplementation } from './fsOperations.js'

const PROVIDER_ENV_FILENAME = 'providers.env'

let didLoadProviderEnvFile = false

export function getProviderEnvFilePath(): string {
  return join(getClaudeConfigHomeDir(), PROVIDER_ENV_FILENAME)
}

function parseProviderEnvValue(rawValue: string): string {
  const value = rawValue.trim()
  if (value.length === 0) {
    return ''
  }

  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value)
    } catch {
      return value.slice(1, -1)
    }
  }

  if (value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1)
  }

  return value
}

function formatProviderEnvValue(value: string): string {
  if (/^[A-Za-z0-9_./:@%-]+$/.test(value)) {
    return value
  }
  return JSON.stringify(value)
}

export function readProviderEnvFile(): Record<string, string> {
  const path = getProviderEnvFilePath()
  try {
    const content = readFileSync(path)
    const entries: Record<string, string> = {}

    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (trimmed.length === 0 || trimmed.startsWith('#')) {
        continue
      }

      const separatorIndex = trimmed.indexOf('=')
      if (separatorIndex <= 0) {
        continue
      }

      const key = trimmed.slice(0, separatorIndex).trim()
      if (!key) {
        continue
      }

      const rawValue = trimmed.slice(separatorIndex + 1)
      entries[key] = parseProviderEnvValue(rawValue)
    }

    return entries
  } catch {
    return {}
  }
}

export function hasProviderEnvFile(): boolean {
  return getFsImplementation().existsSync(getProviderEnvFilePath())
}

export function loadProviderEnvFileIntoProcessEnv(): void {
  if (didLoadProviderEnvFile) {
    return
  }
  didLoadProviderEnvFile = true

  const entries = readProviderEnvFile()
  for (const [key, value] of Object.entries(entries)) {
    if (process.env[key] === undefined) {
      process.env[key] = value
    }
  }

  if (Object.keys(entries).length > 0) {
    logForDebugging(
      `[providerEnvFile] loaded ${Object.keys(entries).length} entries from ${getProviderEnvFilePath()}`,
    )
  }
}

export function updateProviderEnvFile(
  updates: Record<string, string | undefined>,
): string {
  const path = getProviderEnvFilePath()
  const merged = {
    ...readProviderEnvFile(),
  }

  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined || value.length === 0) {
      delete merged[key]
    } else {
      merged[key] = value
    }
  }

  const lines = [
    '# Claude Code provider credentials and defaults',
    '# Loaded automatically on startup.',
    '',
    ...Object.keys(merged)
      .sort((a, b) => a.localeCompare(b))
      .map(key => `${key}=${formatProviderEnvValue(merged[key]!)}`),
    '',
  ]

  getFsImplementation().mkdirSync(dirname(path), { recursive: true })
  writeFileSyncAndFlush_DEPRECATED(path, lines.join('\n'))

  return path
}

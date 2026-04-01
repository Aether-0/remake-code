import type {
  BetaJSONOutputFormat,
  BetaToolChoiceAuto,
  BetaToolChoiceTool,
  BetaToolUnion,
} from '@anthropic-ai/sdk/resources/beta/messages/messages.mjs'
import { APIUserAbortError } from '@anthropic-ai/sdk/error'
import type {
  MessageParam,
  Tool,
  ToolChoice,
} from '@anthropic-ai/sdk/resources/index.mjs'
import { randomUUID } from 'crypto'
import type { QuerySource } from 'src/constants/querySource.js'
import type { AssistantMessage, Message } from 'src/types/message.js'
import type { Tools, ToolPermissionContext } from 'src/Tool.js'
import { TOOL_SEARCH_TOOL_NAME } from 'src/tools/ToolSearchTool/constants.js'
import type { AgentDefinition } from 'src/tools/AgentTool/loadAgentsDir.js'
import { toolMatchesName } from 'src/Tool.js'
import {
  extractTextContent,
  normalizeMessagesForAPI,
} from 'src/utils/messages.js'
import { jsonStringify } from 'src/utils/slowOperations.js'
import type { SystemPrompt } from 'src/utils/systemPromptType.js'
import { toolToAPISchema } from 'src/utils/api.js'
import { getModelMaxOutputTokens } from 'src/utils/context.js'
import {
  getAPIProvider,
  getDefaultProviderFastModel,
  getNonAnthropicProviderLabel,
  getProviderApiKey,
  getProviderBaseUrl,
  getProviderEnvHints,
  isOpenAICompatibleProvider,
  type OpenAICompatibleProvider,
} from 'src/utils/model/providers.js'
import { getProviderEnvFilePath } from 'src/utils/providerEnvFile.js'
import { EMPTY_USAGE } from './emptyUsage.js'
import { getAssistantMessageFromError } from './errors.js'

type OpenAICompatibleMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content?: string | Array<{ type: 'text'; text: string }>
  tool_call_id?: string
  tool_calls?: Array<{
    id: string
    type: 'function'
    function: {
      name: string
      arguments: string
    }
  }>
}

type OpenAICompatibleToolSchema = {
  type: 'function'
  function: {
    name: string
    description?: string
    parameters: Record<string, unknown>
  }
}

type OpenAIResponsesMessageInputItem = {
  role: 'user' | 'assistant'
  content: string
}

type OpenAIResponsesFunctionCallItem = {
  type: 'function_call'
  id?: string
  call_id: string
  name: string
  arguments: string
  status?: 'completed'
}

type OpenAIResponsesFunctionCallOutputItem = {
  type: 'function_call_output'
  call_id: string
  output: string
}

type OpenAIResponsesReasoningItem = {
  id?: string
  type: 'reasoning'
  summary?: unknown[]
  content?: unknown[]
  encrypted_content?: string
  [key: string]: unknown
}

type OpenAIResponsesInputItem =
  | OpenAIResponsesMessageInputItem
  | OpenAIResponsesFunctionCallItem
  | OpenAIResponsesFunctionCallOutputItem
  | OpenAIResponsesReasoningItem

type OpenAIResponsesFunctionTool = {
  type: 'function'
  name: string
  description?: string
  parameters: Record<string, unknown>
  strict?: boolean
}

type OpenAIResponsesOutputItem =
  | {
      type: 'message'
      id?: string
      status?: string
      role?: 'assistant'
      content?: Array<{
        type?: string
        text?: string
      }>
    }
  | {
      type: 'function_call'
      id?: string
      call_id?: string
      name?: string
      arguments?: string
      status?: string
    }
  | OpenAIResponsesReasoningItem

type OpenAIResponsesTextFormat =
  | { type: 'text' }
  | {
      type: 'json_schema'
      name: string
      schema: Record<string, unknown>
      strict: boolean
      description?: string
    }

type OpenAIResponsesResponse = {
  id?: string
  model?: string
  status?: string
  error?: { message?: string } | null
  incomplete_details?: { reason?: string } | null
  output?: OpenAIResponsesOutputItem[]
  usage?: {
    input_tokens?: number
    output_tokens?: number
    total_tokens?: number
    input_tokens_details?: {
      cached_tokens?: number
    }
    output_tokens_details?: {
      reasoning_tokens?: number
    }
  }
}

type OpenAICompatibleChoice = {
  message?: {
    content?: string | Array<{ type?: string; text?: string }>
    refusal?: string | null
    tool_calls?: Array<{
      id?: string
      type?: 'function'
      function?: {
        name?: string
        arguments?: string
      }
    }> | null
  }
  finish_reason?: string | null
}

type OpenAICompatibleResponse = {
  id?: string
  model?: string
  request_id?: string
  choices?: OpenAICompatibleChoice[]
  usage?: {
    prompt_tokens?: number
    completion_tokens?: number
    total_tokens?: number
    prompt_tokens_details?: {
      cached_tokens?: number
    }
  }
}

type QueryOptions = {
  getToolPermissionContext: () => Promise<ToolPermissionContext>
  model: string
  toolChoice?: BetaToolChoiceTool | BetaToolChoiceAuto
  maxOutputTokensOverride?: number
  querySource: QuerySource
  agents: AgentDefinition[]
  allowedAgentTypes?: string[]
  temperatureOverride?: number
  outputFormat?: BetaJSONOutputFormat
  fetchOverride?: typeof globalThis.fetch
  extraToolSchemas?: BetaToolUnion[]
}

type SideQueryOptions = {
  model: string
  system?: string
  messages: MessageParam[]
  tools?: Tool[] | BetaToolUnion[]
  toolChoice?: ToolChoice
  outputFormat?: BetaJSONOutputFormat
  maxTokens?: number
  signal?: AbortSignal
  temperature?: number
  stopSequences?: string[]
}

function ensureOpenAICompatibleProvider(): OpenAICompatibleProvider {
  const provider = getAPIProvider()
  if (!isOpenAICompatibleProvider(provider)) {
    throw new Error('Expected a non-Anthropic provider')
  }
  return provider
}

const RESPONSES_REASONING_SIGNATURE_PREFIX = 'openai-responses-reasoning:'

function shouldUseOpenAIResponsesApi(model: string): boolean {
  return getAPIProvider() === 'openai' && /codex/i.test(model)
}

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '')
}

function getOpenAICompatibleMaxTokens(
  model: string,
  override?: number,
): number {
  if (override !== undefined) {
    return override
  }

  return getModelMaxOutputTokens(model).default
}

function getOpenAIResponsesCallIdentifiers(sourceId?: string): {
  itemId: string
  callId: string
} {
  const raw = sourceId?.trim()
  const normalized = raw?.replace(/^(call_|fc_)/i, '') ?? ''
  const token =
    normalized.replace(/[^A-Za-z0-9]/g, '') ||
    randomUUID().replace(/[^A-Za-z0-9]/g, '')

  return {
    itemId: `fc_${token}`,
    callId: `call_${token}`,
  }
}

function getMissingProviderApiKeyError(
  provider: OpenAICompatibleProvider,
): string {
  const hints = getProviderEnvHints(provider)
  return `Missing ${getNonAnthropicProviderLabel(provider)} API key. Set ${hints.apiKeyEnv.join(' or ')} in ${getProviderEnvFilePath()}, your shell environment, or use ${hints.selectionFlag}.`
}

type ResolvedProviderApiKey = {
  apiKey: string
  source: 'override' | 'env'
}

async function resolveProviderApiKey(
  provider: OpenAICompatibleProvider,
  override?: string,
): Promise<ResolvedProviderApiKey | null> {
  if (override) {
    return {
      apiKey: override,
      source: 'override',
    }
  }

  const configuredApiKey = getProviderApiKey(provider)
  if (configuredApiKey) {
    return {
      apiKey: configuredApiKey,
      source: 'env',
    }
  }

  return null
}

function serializeResponsesReasoningItem(
  item: OpenAIResponsesReasoningItem,
): string {
  return `${RESPONSES_REASONING_SIGNATURE_PREFIX}${JSON.stringify(item)}`
}

function deserializeResponsesReasoningItem(
  signature: unknown,
): OpenAIResponsesReasoningItem | null {
  if (
    typeof signature !== 'string' ||
    !signature.startsWith(RESPONSES_REASONING_SIGNATURE_PREFIX)
  ) {
    return null
  }

  try {
    const parsed = JSON.parse(
      signature.slice(RESPONSES_REASONING_SIGNATURE_PREFIX.length),
    )
    if (
      parsed &&
      typeof parsed === 'object' &&
      'type' in parsed &&
      parsed.type === 'reasoning'
    ) {
      return parsed as OpenAIResponsesReasoningItem
    }
  } catch {
    return null
  }

  return null
}

function stringifyUnknown(value: unknown): string {
  if (typeof value === 'string') {
    return value
  }
  if (Array.isArray(value)) {
    const text = extractTextContent(value as Array<{ type: string }>, '\n')
    if (text.trim().length > 0) {
      return text
    }
  }
  try {
    return jsonStringify(value)
  } catch {
    return String(value)
  }
}

function renderUnsupportedBlock(type: string): string {
  return `[${type} block omitted for the current provider]`
}

function toolResultContentToText(
  content: unknown,
  isError?: boolean,
): string {
  const prefix = isError ? '[Tool error]\n' : ''
  if (typeof content === 'string') {
    return prefix + content
  }
  if (Array.isArray(content)) {
    const text = extractTextContent(content as Array<{ type: string }>, '\n')
    if (text.trim().length > 0) {
      return prefix + text
    }
  }
  return prefix + stringifyUnknown(content)
}

function assistantContentToOpenAIMessage(
  content: unknown,
): OpenAICompatibleMessage {
  if (typeof content === 'string') {
    return {
      role: 'assistant',
      content,
    }
  }

  const textParts: string[] = []
  const toolCalls: NonNullable<OpenAICompatibleMessage['tool_calls']> = []

  if (Array.isArray(content)) {
    for (const block of content) {
      if (!block || typeof block !== 'object' || !('type' in block)) {
        continue
      }
      const typedBlock = block as {
        type: string
        text?: string
        id?: string
        name?: string
        input?: unknown
      }

      switch (typedBlock.type) {
        case 'text':
          if (typedBlock.text) {
            textParts.push(typedBlock.text)
          }
          break
        case 'tool_use':
          toolCalls.push({
            id: typedBlock.id || randomUUID(),
            type: 'function',
            function: {
              name: typedBlock.name || 'unknown_tool',
              arguments: JSON.stringify(typedBlock.input ?? {}),
            },
          })
          break
        case 'thinking':
        case 'redacted_thinking':
          break
        default:
          break
      }
    }
  }

  return {
    role: 'assistant',
    ...(textParts.length > 0 ? { content: textParts.join('\n\n') } : {}),
    ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
  }
}

function assistantContentToOpenAIResponsesInput(
  content: unknown,
): OpenAIResponsesInputItem[] {
  if (typeof content === 'string') {
    return [{ role: 'assistant', content }]
  }

  const items: OpenAIResponsesInputItem[] = []
  const textParts: string[] = []

  const flushText = () => {
    if (textParts.length === 0) {
      return
    }
    items.push({
      role: 'assistant',
      content: textParts.join('\n\n'),
    })
    textParts.length = 0
  }

  if (Array.isArray(content)) {
    for (const block of content) {
      if (!block || typeof block !== 'object' || !('type' in block)) {
        continue
      }
      const typedBlock = block as {
        type: string
        text?: string
        id?: string
        name?: string
        input?: unknown
        signature?: string
      }

      switch (typedBlock.type) {
        case 'text':
          if (typedBlock.text) {
            textParts.push(typedBlock.text)
          }
          break
        case 'tool_use': {
          flushText()
          const { itemId, callId } = getOpenAIResponsesCallIdentifiers(
            typedBlock.id,
          )
          items.push({
            type: 'function_call',
            id: itemId,
            call_id: callId,
            name: typedBlock.name || 'unknown_tool',
            arguments: JSON.stringify(typedBlock.input ?? {}),
            status: 'completed',
          })
          break
        }
        case 'thinking': {
          const reasoningItem = deserializeResponsesReasoningItem(
            typedBlock.signature,
          )
          if (reasoningItem) {
            flushText()
            items.push(reasoningItem)
          }
          break
        }
        case 'redacted_thinking':
          break
        default:
          break
      }
    }
  }

  flushText()

  return items
}

function userContentToOpenAIMessages(content: unknown): OpenAICompatibleMessage[] {
  if (typeof content === 'string') {
    return [{ role: 'user', content }]
  }

  if (!Array.isArray(content)) {
    return [{ role: 'user', content: stringifyUnknown(content) }]
  }

  const messages: OpenAICompatibleMessage[] = []
  const textParts: string[] = []

  const flushText = () => {
    if (textParts.length === 0) {
      return
    }
    messages.push({
      role: 'user',
      content: textParts.join('\n\n'),
    })
    textParts.length = 0
  }

  for (const block of content) {
    if (!block || typeof block !== 'object' || !('type' in block)) {
      continue
    }
    const typedBlock = block as {
      type: string
      text?: string
      tool_use_id?: string
      content?: unknown
      is_error?: boolean
    }

    switch (typedBlock.type) {
      case 'text':
        if (typedBlock.text) {
          textParts.push(typedBlock.text)
        }
        break
      case 'tool_result':
        flushText()
        messages.push({
          role: 'tool',
          tool_call_id: typedBlock.tool_use_id || randomUUID(),
          content: toolResultContentToText(
            typedBlock.content,
            typedBlock.is_error,
          ),
        })
        break
      case 'thinking':
      case 'redacted_thinking':
        break
      default:
        textParts.push(renderUnsupportedBlock(typedBlock.type))
        break
    }
  }

  flushText()

  return messages.length > 0
    ? messages
    : [{ role: 'user', content: '' }]
}

function userContentToOpenAIResponsesInput(
  content: unknown,
): OpenAIResponsesInputItem[] {
  if (typeof content === 'string') {
    return [{ role: 'user', content }]
  }

  if (!Array.isArray(content)) {
    return [{ role: 'user', content: stringifyUnknown(content) }]
  }

  const items: OpenAIResponsesInputItem[] = []
  const textParts: string[] = []

  const flushText = () => {
    if (textParts.length === 0) {
      return
    }
    items.push({
      role: 'user',
      content: textParts.join('\n\n'),
    })
    textParts.length = 0
  }

  for (const block of content) {
    if (!block || typeof block !== 'object' || !('type' in block)) {
      continue
    }
    const typedBlock = block as {
      type: string
      text?: string
      tool_use_id?: string
      content?: unknown
      is_error?: boolean
    }

    switch (typedBlock.type) {
      case 'text':
        if (typedBlock.text) {
          textParts.push(typedBlock.text)
        }
        break
      case 'tool_result':
        flushText()
        const { callId } = getOpenAIResponsesCallIdentifiers(
          typedBlock.tool_use_id,
        )
        items.push({
          type: 'function_call_output',
          call_id: callId,
          output: toolResultContentToText(
            typedBlock.content,
            typedBlock.is_error,
          ),
        })
        break
      case 'thinking':
      case 'redacted_thinking':
        break
      default:
        textParts.push(renderUnsupportedBlock(typedBlock.type))
        break
    }
  }

  flushText()

  return items.length > 0 ? items : [{ role: 'user', content: '' }]
}

function convertConversationMessages(
  messages: Array<{ role: string; content: unknown }>,
): OpenAICompatibleMessage[] {
  const converted: OpenAICompatibleMessage[] = []

  for (const message of messages) {
    if (message.role === 'assistant') {
      converted.push(assistantContentToOpenAIMessage(message.content))
      continue
    }
    converted.push(...userContentToOpenAIMessages(message.content))
  }

  return converted
}

function convertConversationToResponsesInput(
  messages: Array<{ role: string; content: unknown }>,
): OpenAIResponsesInputItem[] {
  const converted: OpenAIResponsesInputItem[] = []

  for (const message of messages) {
    if (message.role === 'assistant') {
      converted.push(...assistantContentToOpenAIResponsesInput(message.content))
      continue
    }
    converted.push(...userContentToOpenAIResponsesInput(message.content))
  }

  return converted
}

async function buildInternalToolSchemas(
  tools: Tools,
  options: {
    getToolPermissionContext: () => Promise<ToolPermissionContext>
    agents: AgentDefinition[]
    allowedAgentTypes?: string[]
    model?: string
  },
): Promise<OpenAICompatibleToolSchema[]> {
  const filteredTools = tools.filter(
    tool => !toolMatchesName(tool, TOOL_SEARCH_TOOL_NAME),
  )

  const schemas = await Promise.all(
    filteredTools.map(tool =>
      toolToAPISchema(tool, {
        getToolPermissionContext: options.getToolPermissionContext,
        tools,
        agents: options.agents,
        allowedAgentTypes: options.allowedAgentTypes,
        model: options.model,
      }),
    ),
  )

  return convertAnthropicToolSchemas(schemas)
}

async function buildInternalResponsesToolSchemas(
  tools: Tools,
  options: {
    getToolPermissionContext: () => Promise<ToolPermissionContext>
    agents: AgentDefinition[]
    allowedAgentTypes?: string[]
    model?: string
  },
): Promise<OpenAIResponsesFunctionTool[]> {
  const filteredTools = tools.filter(
    tool => !toolMatchesName(tool, TOOL_SEARCH_TOOL_NAME),
  )

  const schemas = await Promise.all(
    filteredTools.map(tool =>
      toolToAPISchema(tool, {
        getToolPermissionContext: options.getToolPermissionContext,
        tools,
        agents: options.agents,
        allowedAgentTypes: options.allowedAgentTypes,
        model: options.model,
      }),
    ),
  )

  return convertAnthropicToolSchemasToResponses(schemas)
}

function convertAnthropicToolSchemas(
  tools?: Tool[] | BetaToolUnion[],
): OpenAICompatibleToolSchema[] | undefined {
  if (!tools || tools.length === 0) {
    return undefined
  }

  return tools.map(tool => ({
    type: 'function',
    function: {
      name: tool.name,
      ...(tool.description ? { description: tool.description } : {}),
      parameters: ((tool as { input_schema?: Record<string, unknown> }).input_schema ??
        {
          type: 'object',
          properties: {},
        }) as Record<string, unknown>,
    },
  }))
}

function convertAnthropicToolSchemasToResponses(
  tools?: Tool[] | BetaToolUnion[],
): OpenAIResponsesFunctionTool[] {
  if (!tools || tools.length === 0) {
    return []
  }

  return tools.map(tool => ({
    type: 'function',
    name: tool.name,
    ...(tool.description ? { description: tool.description } : {}),
    parameters: ((tool as { input_schema?: Record<string, unknown> }).input_schema ??
      {
        type: 'object',
        properties: {},
      }) as Record<string, unknown>,
    // Anthropic-origin schemas are not guaranteed to satisfy Responses strict mode.
    strict: false,
  }))
}

function convertToolChoice(
  toolChoice?: ToolChoice | BetaToolChoiceTool | BetaToolChoiceAuto,
  provider?: OpenAICompatibleProvider,
):
  | 'auto'
  | 'none'
  | 'required'
  | {
      type: 'function'
      function: {
        name: string
      }
    }
  | undefined {
  if (!toolChoice || typeof toolChoice !== 'object' || !('type' in toolChoice)) {
    return undefined
  }

  switch (toolChoice.type) {
    case 'auto':
      return 'auto'
    case 'any':
      return 'required'
    case 'tool':
      return {
        type: 'function',
        function: { name: toolChoice.name },
      }
    default:
      return undefined
  }
}

function convertToolChoiceToResponses(
  toolChoice?: ToolChoice | BetaToolChoiceTool | BetaToolChoiceAuto,
):
  | 'auto'
  | 'none'
  | 'required'
  | {
      type: 'function'
      name: string
    }
  | undefined {
  if (!toolChoice || typeof toolChoice !== 'object' || !('type' in toolChoice)) {
    return undefined
  }

  switch (toolChoice.type) {
    case 'auto':
      return 'auto'
    case 'any':
      return 'required'
    case 'tool':
      return {
        type: 'function',
        name: toolChoice.name,
      }
    default:
      return undefined
  }
}

function convertOutputFormat(
  outputFormat?: BetaJSONOutputFormat,
):
  | {
      type: 'json_schema'
      json_schema: {
        name: string
        strict: boolean
        schema: Record<string, unknown>
        description?: string
      }
    }
  | undefined {
  if (!outputFormat || outputFormat.type !== 'json_schema') {
    return undefined
  }

  const format = outputFormat as BetaJSONOutputFormat & {
    name?: string
    description?: string
    strict?: boolean
    schema: Record<string, unknown>
  }

  return {
    type: 'json_schema',
    json_schema: {
      name: format.name || 'structured_output',
      strict: format.strict ?? true,
      schema: format.schema,
      ...(format.description ? { description: format.description } : {}),
    },
  }
}

function convertOutputFormatToResponses(
  outputFormat?: BetaJSONOutputFormat,
): OpenAIResponsesTextFormat | undefined {
  if (!outputFormat || outputFormat.type !== 'json_schema') {
    return undefined
  }

  const format = outputFormat as BetaJSONOutputFormat & {
    name?: string
    description?: string
    strict?: boolean
    schema: Record<string, unknown>
  }

  return {
    type: 'json_schema',
    name: format.name || 'structured_output',
    strict: format.strict ?? true,
    schema: format.schema,
    ...(format.description ? { description: format.description } : {}),
  }
}

function responseUsageToInternalUsage(
  response: OpenAICompatibleResponse,
): typeof EMPTY_USAGE {
  return {
    ...EMPTY_USAGE,
    input_tokens: response.usage?.prompt_tokens ?? 0,
    output_tokens: response.usage?.completion_tokens ?? 0,
    cache_read_input_tokens:
      response.usage?.prompt_tokens_details?.cached_tokens ?? 0,
  }
}

function responsesUsageToInternalUsage(
  response: OpenAIResponsesResponse,
): typeof EMPTY_USAGE {
  return {
    ...EMPTY_USAGE,
    input_tokens: response.usage?.input_tokens ?? 0,
    output_tokens: response.usage?.output_tokens ?? 0,
    cache_read_input_tokens:
      response.usage?.input_tokens_details?.cached_tokens ?? 0,
  }
}

function mapStopReason(finishReason?: string | null): string | null {
  switch (finishReason) {
    case 'tool_calls':
    case 'function_call':
      return 'tool_use'
    case 'length':
      return 'max_tokens'
    case 'content_filter':
      return 'refusal'
    case 'stop':
      return 'end_turn'
    default:
      return finishReason ?? 'end_turn'
  }
}

function mapResponsesStopReason(
  response: OpenAIResponsesResponse,
): string | null {
  if (response.output?.some(item => item.type === 'function_call')) {
    return 'tool_use'
  }

  const incompleteReason = response.incomplete_details?.reason
  if (incompleteReason) {
    return incompleteReason === 'max_output_tokens'
      ? 'max_tokens'
      : incompleteReason
  }

  return 'end_turn'
}

function responseMessageToAssistantMessage(
  response: OpenAICompatibleResponse,
  model: string,
): AssistantMessage {
  const choice = response.choices?.[0]
  const responseMessage = choice?.message
  const contentBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'tool_use'; id: string; name: string; input: unknown }
  > = []

  if (typeof responseMessage?.content === 'string') {
    if (responseMessage.content.length > 0) {
      contentBlocks.push({ type: 'text', text: responseMessage.content })
    }
  } else if (Array.isArray(responseMessage?.content)) {
    for (const block of responseMessage.content) {
      if (typeof block?.text === 'string') {
        contentBlocks.push({ type: 'text', text: block.text })
      }
    }
  }

  if (responseMessage?.refusal) {
    contentBlocks.push({ type: 'text', text: responseMessage.refusal })
  }

  for (const toolCall of responseMessage?.tool_calls ?? []) {
    const toolName = toolCall.function?.name
    if (!toolName) {
      continue
    }
    let parsedInput: unknown = {}
    try {
      parsedInput = JSON.parse(toolCall.function?.arguments || '{}')
    } catch {
      parsedInput = {}
    }
    contentBlocks.push({
      type: 'tool_use',
      id: toolCall.id || randomUUID(),
      name: toolName,
      input: parsedInput,
    })
  }

  if (contentBlocks.length === 0) {
    contentBlocks.push({ type: 'text', text: '' })
  }

  return {
    type: 'assistant',
    uuid: randomUUID(),
    timestamp: new Date().toISOString(),
    requestId: response.request_id ?? response.id,
    message: {
      id: response.id || randomUUID(),
      container: null,
      model: response.model || model,
      role: 'assistant',
      stop_reason: mapStopReason(choice?.finish_reason),
      stop_sequence: null,
      type: 'message',
      usage: responseUsageToInternalUsage(response),
      content: contentBlocks,
      context_management: null,
    },
  } as AssistantMessage
}

function responsesToAssistantMessage(
  response: OpenAIResponsesResponse,
  model: string,
): AssistantMessage {
  const contentBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'tool_use'; id: string; name: string; input: unknown }
    | { type: 'thinking'; thinking: string; signature: string }
  > = []

  for (const item of response.output ?? []) {
    if (item.type === 'reasoning') {
      contentBlocks.push({
        type: 'thinking',
        thinking: '',
        signature: serializeResponsesReasoningItem(item),
      })
      continue
    }

    if (item.type === 'function_call') {
      const toolName = item.name
      if (!toolName) {
        continue
      }
      let parsedInput: unknown = {}
      try {
        parsedInput = JSON.parse(item.arguments || '{}')
      } catch {
        parsedInput = {}
      }
      contentBlocks.push({
        type: 'tool_use',
        id: getOpenAIResponsesCallIdentifiers(item.call_id || item.id).callId,
        name: toolName,
        input: parsedInput,
      })
      continue
    }

    if (item.type === 'message') {
      for (const part of item.content ?? []) {
        if (part.type === 'output_text' && typeof part.text === 'string') {
          contentBlocks.push({ type: 'text', text: part.text })
        }
      }
    }
  }

  if (contentBlocks.length === 0) {
    contentBlocks.push({ type: 'text', text: '' })
  }

  return {
    type: 'assistant',
    uuid: randomUUID(),
    timestamp: new Date().toISOString(),
    requestId: response.id,
    message: {
      id: response.id || randomUUID(),
      container: null,
      model: response.model || model,
      role: 'assistant',
      stop_reason: mapResponsesStopReason(response),
      stop_sequence: null,
      type: 'message',
      usage: responsesUsageToInternalUsage(response),
      content: contentBlocks,
      context_management: null,
    },
  } as AssistantMessage
}

async function requestOpenAIResponses({
  model,
  instructions,
  input,
  tools,
  toolChoice,
  outputFormat,
  maxTokens,
  temperature,
  signal,
  fetchOverride,
  apiKeyOverride,
}: {
  model: string
  instructions?: string
  input: OpenAIResponsesInputItem[]
  tools?: OpenAIResponsesFunctionTool[]
  toolChoice?: ReturnType<typeof convertToolChoiceToResponses>
  outputFormat?: ReturnType<typeof convertOutputFormatToResponses>
  maxTokens: number
  temperature?: number
  signal?: AbortSignal
  fetchOverride?: typeof globalThis.fetch
  apiKeyOverride?: string
}): Promise<OpenAIResponsesResponse> {
  const provider = ensureOpenAICompatibleProvider()
  if (provider !== 'openai') {
    throw new Error('Responses API compatibility is currently only enabled for OpenAI')
  }

  const resolvedApiKey = await resolveProviderApiKey(provider, apiKeyOverride)
  if (!resolvedApiKey) {
    throw new Error(getMissingProviderApiKeyError(provider))
  }

  const url = `${trimTrailingSlash(getProviderBaseUrl(provider))}/responses`
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${resolvedApiKey.apiKey}`,
  }

  const body = {
    model,
    ...(instructions ? { instructions } : {}),
    input,
    max_output_tokens: maxTokens,
    ...(tools && tools.length > 0 ? { tools } : {}),
    ...(toolChoice ? { tool_choice: toolChoice } : {}),
    ...(outputFormat ? { text: { format: outputFormat } } : {}),
    ...(temperature !== undefined ? { temperature } : {}),
    stream: false,
  }

  const fetchImpl = fetchOverride ?? globalThis.fetch
  let lastError: Error | undefined

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal,
      })

      const raw = await response.text()
      let parsed: unknown = undefined
      if (raw.length > 0) {
        try {
          parsed = JSON.parse(raw)
        } catch {
          parsed = raw
        }
      }

      if (response.ok) {
        return (parsed ?? {}) as OpenAIResponsesResponse
      }

      const message =
        typeof parsed === 'object' &&
        parsed !== null &&
        'error' in parsed &&
        typeof parsed.error === 'object' &&
        parsed.error !== null &&
        'message' in parsed.error &&
        typeof parsed.error.message === 'string'
          ? parsed.error.message
          : typeof parsed === 'string'
            ? parsed
            : response.statusText

      const error = new Error(`OpenAI Responses API error (${response.status}): ${message}`)

      if (response.status === 429 || response.status >= 500) {
        lastError = error
        if (attempt < 3) {
          await new Promise(resolve => setTimeout(resolve, attempt * 250))
          continue
        }
      }

      throw error
    } catch (error) {
      if (signal?.aborted) {
        throw error
      }
      lastError = error as Error
      if (attempt >= 3) {
        break
      }
      await new Promise(resolve => setTimeout(resolve, attempt * 250))
    }
  }

  throw lastError ?? new Error('OpenAI Responses request failed')
}

async function requestOpenAICompatibleCompletion({
  model,
  messages,
  tools,
  toolChoice,
  outputFormat,
  maxTokens,
  temperature,
  signal,
  fetchOverride,
  apiKeyOverride,
  stopSequences,
}: {
  model: string
  messages: OpenAICompatibleMessage[]
  tools?: OpenAICompatibleToolSchema[]
  toolChoice?: ReturnType<typeof convertToolChoice>
  outputFormat?: ReturnType<typeof convertOutputFormat>
  maxTokens: number
  temperature?: number
  signal?: AbortSignal
  fetchOverride?: typeof globalThis.fetch
  apiKeyOverride?: string
  stopSequences?: string[]
}): Promise<OpenAICompatibleResponse> {
  const provider = ensureOpenAICompatibleProvider()
  const resolvedApiKey = await resolveProviderApiKey(provider, apiKeyOverride)
  if (!resolvedApiKey) {
    throw new Error(getMissingProviderApiKeyError(provider))
  }

  const url = `${trimTrailingSlash(getProviderBaseUrl(provider))}/chat/completions`
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${resolvedApiKey.apiKey}`,
  }

  const fetchImpl = fetchOverride ?? globalThis.fetch
  let lastError: Error | undefined

  for (let attempt = 1; attempt <= 3; attempt++) {
    const body = {
      model,
      messages,
      max_completion_tokens: maxTokens,
      ...(tools && tools.length > 0 ? { tools } : {}),
      ...(toolChoice ? { tool_choice: toolChoice } : {}),
      ...(outputFormat ? { response_format: outputFormat } : {}),
      ...(temperature !== undefined ? { temperature } : {}),
      ...(stopSequences && stopSequences.length > 0 ? { stop: stopSequences } : {}),
      stream: false,
    }

    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal,
      })

      const raw = await response.text()
      let parsed: unknown = undefined
      if (raw.length > 0) {
        try {
          parsed = JSON.parse(raw)
        } catch {
          parsed = raw
        }
      }

      if (response.ok) {
        return (parsed ?? {}) as OpenAICompatibleResponse
      }

      const message =
        typeof parsed === 'object' &&
        parsed !== null &&
        'error' in parsed &&
        typeof parsed.error === 'object' &&
        parsed.error !== null &&
        'message' in parsed.error &&
        typeof parsed.error.message === 'string'
          ? parsed.error.message
          : typeof parsed === 'string'
            ? parsed
            : response.statusText

      const providerLabel = getNonAnthropicProviderLabel(provider)
      const error = new Error(
        `${providerLabel} API error (${response.status}): ${message}`,
      )

      if (
        response.status === 429 ||
        response.status >= 500
      ) {
        lastError = error
        if (attempt < 3) {
          await new Promise(resolve => setTimeout(resolve, attempt * 250))
          continue
        }
      }

      throw error
    } catch (error) {
      if (signal?.aborted) {
        throw error
      }
      lastError = error as Error
      if (attempt >= 3) {
        break
      }
      await new Promise(resolve => setTimeout(resolve, attempt * 250))
    }
  }

  throw lastError ?? new Error('OpenAI-compatible completion failed')
}

export async function queryOpenAICompatibleModel({
  messages,
  systemPrompt,
  tools,
  signal,
  options,
}: {
  messages: Message[]
  systemPrompt: SystemPrompt
  tools: Tools
  signal: AbortSignal
  options: QueryOptions
}): Promise<AssistantMessage> {
  try {
    const normalizedMessages = normalizeMessagesForAPI(messages, tools).map(
      message => ({
        role: message.message.role,
        content: message.message.content,
      }),
    )

    const maxTokens = getOpenAICompatibleMaxTokens(
      options.model,
      options.maxOutputTokensOverride,
    )

    if (shouldUseOpenAIResponsesApi(options.model)) {
      const toolSchemas = await buildInternalResponsesToolSchemas(tools, {
        getToolPermissionContext: options.getToolPermissionContext,
        agents: options.agents,
        allowedAgentTypes: options.allowedAgentTypes,
        model: options.model,
      })

      const response = await requestOpenAIResponses({
        model: options.model,
        instructions:
          systemPrompt.length > 0 ? systemPrompt.join('\n\n') : undefined,
        input: convertConversationToResponsesInput(normalizedMessages),
        tools: [
          ...toolSchemas,
          ...convertAnthropicToolSchemasToResponses(options.extraToolSchemas),
        ],
        toolChoice: convertToolChoiceToResponses(options.toolChoice),
        outputFormat: convertOutputFormatToResponses(options.outputFormat),
        maxTokens,
        temperature: options.temperatureOverride,
        signal,
        fetchOverride: options.fetchOverride,
      })

      return responsesToAssistantMessage(response, options.model)
    }

    const convertedMessages = convertConversationMessages(normalizedMessages)
    const toolSchemas = await buildInternalToolSchemas(tools, {
      getToolPermissionContext: options.getToolPermissionContext,
      agents: options.agents,
      allowedAgentTypes: options.allowedAgentTypes,
      model: options.model,
    })

    const response = await requestOpenAICompatibleCompletion({
      model: options.model,
      messages: [
        ...(systemPrompt.length > 0
          ? [
              {
                role: 'system' as const,
                content: systemPrompt.join('\n\n'),
              },
            ]
          : []),
        ...convertedMessages,
      ],
      tools: [
        ...toolSchemas,
        ...(convertAnthropicToolSchemas(options.extraToolSchemas) ?? []),
      ],
      toolChoice: convertToolChoice(
        options.toolChoice,
        ensureOpenAICompatibleProvider(),
      ),
      outputFormat: convertOutputFormat(options.outputFormat),
      maxTokens,
      temperature: options.temperatureOverride,
      signal,
      fetchOverride: options.fetchOverride,
    })

    return responseMessageToAssistantMessage(response, options.model)
  } catch (error) {
    if (signal.aborted) {
      throw new APIUserAbortError()
    }
    return getAssistantMessageFromError(error, options.model)
  }
}

export async function sideQueryOpenAICompatible({
  model,
  system,
  messages,
  tools,
  toolChoice,
  outputFormat,
  maxTokens = 1024,
  signal,
  temperature,
  stopSequences,
}: SideQueryOptions): Promise<{
  id: string
  model: string
  role: 'assistant'
  type: 'message'
  stop_reason: string | null
  stop_sequence: null
  usage: typeof EMPTY_USAGE
  content: Array<
    | { type: 'text'; text: string }
    | { type: 'tool_use'; id: string; name: string; input: unknown }
    | { type: 'thinking'; thinking: string; signature: string }
  >
  container: null
  context_management: null
}> {
  if (shouldUseOpenAIResponsesApi(model)) {
    const response = await requestOpenAIResponses({
      model,
      instructions: system,
      input: convertConversationToResponsesInput(messages),
      tools: convertAnthropicToolSchemasToResponses(tools),
      toolChoice: convertToolChoiceToResponses(toolChoice),
      outputFormat: convertOutputFormatToResponses(outputFormat),
      maxTokens,
      temperature,
      signal,
    })

    const assistantMessage = responsesToAssistantMessage(response, model)
    return {
      ...assistantMessage.message,
      id: assistantMessage.message.id,
      model: assistantMessage.message.model,
      role: 'assistant',
      type: 'message',
      stop_reason: assistantMessage.message.stop_reason,
      stop_sequence: assistantMessage.message.stop_sequence,
      usage: assistantMessage.message.usage as typeof EMPTY_USAGE,
      content: assistantMessage.message.content as Array<
        | { type: 'text'; text: string }
        | { type: 'tool_use'; id: string; name: string; input: unknown }
        | { type: 'thinking'; thinking: string; signature: string }
      >,
      container: null,
      context_management: null,
    }
  }

  const response = await requestOpenAICompatibleCompletion({
    model,
    messages: [
      ...(system
        ? [
            {
              role: 'system' as const,
              content: system,
            },
          ]
        : []),
      ...convertConversationMessages(messages),
    ],
    tools: convertAnthropicToolSchemas(tools),
    toolChoice: convertToolChoice(toolChoice, ensureOpenAICompatibleProvider()),
    outputFormat: convertOutputFormat(outputFormat),
    maxTokens,
    temperature,
    signal,
    stopSequences,
  })

  const assistantMessage = responseMessageToAssistantMessage(response, model)
  return {
    ...assistantMessage.message,
    id: assistantMessage.message.id,
    model: assistantMessage.message.model,
    role: 'assistant',
    type: 'message',
    stop_reason: assistantMessage.message.stop_reason,
    stop_sequence: assistantMessage.message.stop_sequence,
    usage: assistantMessage.message.usage as typeof EMPTY_USAGE,
    content: assistantMessage.message.content as Array<
      | { type: 'text'; text: string }
      | { type: 'tool_use'; id: string; name: string; input: unknown }
    >,
    container: null,
    context_management: null,
  }
}

export async function verifyOpenAICompatibleApiKey(
  apiKey: string,
  isNonInteractiveSession: boolean,
): Promise<boolean> {
  if (isNonInteractiveSession) {
    return true
  }

  const provider = ensureOpenAICompatibleProvider()
  try {
    await requestOpenAICompatibleCompletion({
      model: getDefaultProviderFastModel(provider) || 'gpt-5-mini',
      messages: [{ role: 'user', content: 'test' }],
      maxTokens: 8,
      apiKeyOverride: apiKey,
    })
    return true
  } catch (error) {
    const text = error instanceof Error ? error.message.toLowerCase() : String(error)
    if (
      text.includes('401') ||
      text.includes('403') ||
      text.includes('invalid') ||
      text.includes('unauthorized') ||
      text.includes('authentication')
    ) {
      return false
    }
    throw error
  }
}

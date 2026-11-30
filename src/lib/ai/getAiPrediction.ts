import { TavilySearch } from '@langchain/tavily'
import { ChatOpenAI } from '@langchain/openai'
import { MessagesAnnotation, StateGraph } from '@langchain/langgraph'
import {
  HumanMessage,
  SystemMessage,
  AIMessage,
} from '@langchain/core/messages'
import { ToolNode } from '@langchain/langgraph/prebuilt'
import { DynamicTool } from '@langchain/core/tools'
import { z } from 'zod'
import { getCurrentBTCPrice } from '@/lib/blockchain/getCurrentBTCPrice'

const SEARCH_DOMAINS: string[] = [
  'polymarket.com',
  'coindesk.com',
  'cointelegraph.com',
  'bitcoin.com',
  'cryptonews.com',
  'bloomberg.com/crypto',
  'reuters.com/markets/currencies',
]

/**
 * Zod used only for post-parse validation.
 * Do not pass this directly to OpenAI strict json_schema — Zod→JSON can emit
 * exclusiveMinimum / anyOf that some models reject.
 */
export const aiPredictionSchema = z.object({
  price: z.number().finite(),
  confidence: z.number().min(0).max(100),
  factors: z.array(z.string()).max(5),
})

export type AiPrediction = z.infer<typeof aiPredictionSchema>

/**
 * Explicit OpenAI strict JSON Schema: every property listed in `required`,
 * no optional fields, no exclusiveMinimum, no anyOf-null.
 */
const aiPredictionJsonSchema = {
  type: 'object',
  properties: {
    price: {
      type: 'number',
      description: "Tomorrow's predicted BTC price in USD",
    },
    confidence: {
      type: 'number',
      minimum: 0,
      maximum: 100,
      description: 'Confidence percentage 0–100',
    },
    factors: {
      type: 'array',
      items: { type: 'string' },
      maxItems: 5,
      description: 'Key market factors behind the prediction',
    },
  },
  required: ['price', 'confidence', 'factors'],
  additionalProperties: false,
} as const

const AI_MODEL = 'gpt-6.2-sol'
/** Hard cap so admin UI cannot spin forever on LLM/tool stalls. */
const AI_PREDICTION_TIMEOUT_MS = 60_000

function createTools() {
  return [
    new TavilySearch({
      maxResults: 5,
      includeDomains: SEARCH_DOMAINS,
      searchDepth: 'advanced',
      topic: 'news',
    }),
    new DynamicTool({
      name: 'getCurrentBTCPrice',
      description: 'Get the current Bitcoin price in USD',
      func: async () => {
        const price = await getCurrentBTCPrice()
        return `Current BTC price is $${price}`
      },
    }),
  ]
}

function createResearchModel(tools: ReturnType<typeof createTools>) {
  // gpt-6.2-sol: tool calling via Responses API; no temperature.
  return new ChatOpenAI({
    model: AI_MODEL,
    useResponsesApi: true,
    timeout: AI_PREDICTION_TIMEOUT_MS,
    maxRetries: 1,
  }).bindTools(tools)
}

/** Structured Outputs via explicit JSON Schema (not Zod→JSON conversion). */
function createStructuredPredictionModel() {
  return new ChatOpenAI({
    model: AI_MODEL,
    useResponsesApi: true,
    timeout: 30_000,
    maxRetries: 1,
  }).withStructuredOutput(aiPredictionJsonSchema, {
    name: 'btc_price_prediction',
    strict: true,
    method: 'jsonSchema',
  })
}

/** Validates AI payload with zod and returns a rounded USD price. Throws on failure. */
export function parseAiPrediction(payload: unknown): number {
  const parsed = aiPredictionSchema.safeParse(payload)

  if (!parsed.success) {
    throw new Error(
      `AI prediction failed: invalid response shape — ${parsed.error.message}`,
    )
  }

  if (!(parsed.data.price > 0)) {
    throw new Error('AI prediction failed: price must be positive')
  }

  return Math.round(parsed.data.price)
}

async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new Error(
              `${label} timed out after ${Math.round(ms / 1000)}s. Check OPENAI_API_KEY / TAVILY_API_KEY and try again.`,
            ),
          )
        }, ms)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function runAiPredictionPipeline(): Promise<number> {
  if (!process.env.OPENAI_API_KEY?.trim()) {
    throw new Error('AI prediction failed: OPENAI_API_KEY is not set')
  }

  const tools = createTools()
  const toolNode = new ToolNode(tools)
  const model = createResearchModel(tools)

  function shouldContinue({ messages }: typeof MessagesAnnotation.State) {
    const lastMessage = messages[messages.length - 1] as AIMessage
    if (lastMessage.tool_calls?.length) {
      return 'tools'
    }
    return '__end__'
  }

  async function callModel(state: typeof MessagesAnnotation.State) {
    const response = await model.invoke(state.messages)
    return { messages: [response] }
  }

  const workflow = new StateGraph(MessagesAnnotation)
    .addNode('agent', callModel)
    .addEdge('__start__', 'agent')
    .addNode('tools', toolNode)
    .addEdge('tools', 'agent')
    .addConditionalEdges('agent', shouldContinue)

  const app = workflow.compile()

  const finalState = await app.invoke({
    messages: [
      new SystemMessage(`You are a cryptocurrency price prediction expert.
Analyze market data and reason about tomorrow's BTC USD price.
Use tools for current price and news/sentiment.
In your final message, clearly state your predicted numeric USD price,
confidence (0-100), and 2-3 key factors.`),
      new HumanMessage(
        "What is the current prediction for tomorrow's Bitcoin price based on market data?",
      ),
    ],
  })

  const analysis =
    finalState.messages[finalState.messages.length - 1].text ?? ''

  if (!analysis.trim()) {
    throw new Error('AI prediction failed: empty model analysis')
  }

  let structuredPayload: unknown
  try {
    structuredPayload = await createStructuredPredictionModel().invoke([
      new SystemMessage(
        `Extract tomorrow's BTC USD price prediction into the JSON schema.
Always include price (number), confidence (0-100), and factors (string array).`,
      ),
      new HumanMessage(analysis),
    ])
  } catch (error) {
    throw new Error(
      `AI prediction failed: structured output error — ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
  }

  return parseAiPrediction(structuredPayload)
}

/**
 * Runs market research via tools, then extracts a zod-validated BTC price.
 * Throws on failure — never silently falls back to CoinGecko.
 */
export async function getAiPrediction(): Promise<number> {
  return withTimeout(
    runAiPredictionPipeline(),
    AI_PREDICTION_TIMEOUT_MS,
    'AI prediction',
  )
}

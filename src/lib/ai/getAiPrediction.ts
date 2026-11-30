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

/** Expected AI prediction payload — validated with zod (no regex scraping). */
export const aiPredictionSchema = z.object({
  price: z
    .number()
    .positive()
    .finite()
    .describe("Tomorrow's predicted BTC price in USD"),
  confidence: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe('Confidence percentage 0–100'),
  factors: z
    .array(z.string())
    .max(5)
    .optional()
    .describe('Key market factors behind the prediction'),
})

export type AiPrediction = z.infer<typeof aiPredictionSchema>

const AI_MODEL = 'gpt-6.2-sol'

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
  }).bindTools(tools)
}

/** Structured Outputs (json_schema) — supported by gpt-6.2-sol. */
function createStructuredPredictionModel() {
  return new ChatOpenAI({
    model: AI_MODEL,
    useResponsesApi: true,
  }).withStructuredOutput(aiPredictionSchema, {
    name: 'btc_price_prediction',
    strict: true,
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

  return Math.round(parsed.data.price)
}

/**
 * Runs market research via tools, then extracts a zod-validated BTC price.
 * Throws on failure — never silently falls back to CoinGecko.
 */
export async function getAiPrediction(): Promise<number> {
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
The price field must be a number (USD). Do not invent unrelated fields.`,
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

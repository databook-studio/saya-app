/** How each provider the engine knows spells its own name. */
const NAMES = new Map([
    ['openai', 'OpenAI'],
    ['anthropic', 'Anthropic'],
    ['gemini', 'Gemini'],
    ['openrouter', 'OpenRouter'],
    ['deepseek', 'DeepSeek'],
    ['groq', 'Groq'],
    ['mistral', 'Mistral'],
    ['xai', 'xAI'],
    ['together', 'Together'],
    ['fireworks', 'Fireworks'],
    ['cerebras', 'Cerebras'],
    ['zai', 'Z.ai'],
    ['moonshot', 'Moonshot'],
    ['huggingface', 'Hugging Face'],
    ['azure', 'Azure OpenAI'],
    ['vertex', 'Google Vertex AI'],
    ['bedrock', 'Amazon Bedrock'],
    ['ollama', 'Ollama'],
    ['lmstudio', 'LM Studio'],
    ['lm_studio', 'LM Studio'],
    ['openai_compatible', 'OpenAI-compatible'],
])

/** The name to show for a provider id. A name the user chose is shown as it is. */
export const providerName = (id: string): string => NAMES.get(id) ?? id

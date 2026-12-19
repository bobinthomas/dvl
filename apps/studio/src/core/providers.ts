/** The providers the Studio can call, and which one a key belongs to. */
export type KeyProvider = "anthropic" | "openai" | "gemini" | "openrouter";

/**
 * The provider a key belongs to, read from its prefix, so pasting a key is
 * enough: the setup screen picks the provider for the visitor.
 */
export function detectProvider(key: string): KeyProvider | undefined {
  const k = key.trim();
  if (k.startsWith("sk-ant-")) return "anthropic";
  if (k.startsWith("sk-or-")) return "openrouter";
  if (k.startsWith("sk-")) return "openai";
  if (k.startsWith("AIza")) return "gemini";
  return undefined;
}

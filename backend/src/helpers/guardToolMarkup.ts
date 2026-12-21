// Some providers return raw tool-call markup in message content instead of a
// structured tool_calls field. Never interpret this text as an action or send
// it to the contact. A generic reply is safer than retaining surrounding text,
// which might falsely claim that an action has already completed.
export const TOOL_MARKUP_FALLBACK = "Não consegui concluir sua solicitação agora. Nossa equipe pode ajudar você.";

export const guardToolMarkup = (text: string): string => {
  // Include truncated call markers and MiniMax's raw channel token. A JSON
  // function name with underscores is also treated as a pseudo-call; this
  // may conservatively suppress a legitimate technical example.
  const xmlMarker = /<\s*\/?\s*(?:tool_ca(?:ll?)?|function_ca(?:ll?)?)/i;
  const tokenMarker = /<\|\s*(?:tool_ca|function_ca)[^|]*(?:\|>|$)/i;
  const miniMaxMarker = /\]\s*<\s*\]\s*minimax\s*\[\s*>/i;
  // Providers can put arguments before name, including nested objects.
  // Looking for the property itself also catches truncated JSON fragments.
  const jsonCall = /["'](?:name|tool_name)["']\s*:\s*["'][a-z][a-z0-9]*(?:_[a-z0-9]+)+["']/i;
  if (xmlMarker.test(text) || tokenMarker.test(text) || miniMaxMarker.test(text) || jsonCall.test(text)) {
    return TOOL_MARKUP_FALLBACK;
  }
  return text;
};

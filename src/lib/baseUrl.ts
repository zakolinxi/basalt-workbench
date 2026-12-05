const ENDPOINT_SUFFIXES: Record<string, string[]> = {
  openai_chat: ["/chat/completions", "/completions", "/models"],
  openai_responses: ["/responses", "/models"],
  anthropic: ["/messages", "/models"],
  openai_images: [
    "/images/generations",
    "/images/edits",
    "/images/variations",
    "/models",
  ],
  ollama: [
    "/api/chat",
    "/api/generate",
    "/api/tags",
    "/api/ps",
    "/api/show",
    "/api/embed",
    "/v1/chat/completions",
    "/v1/models",
    "/api",
    "/v1",
  ],
};

function isVersionSegment(segment: string): boolean {
  return /^v\d[0-9a-z._-]*$/i.test(segment);
}

function isLocalHost(host: string): boolean {
  if (["localhost", "host.docker.internal", "[::1]", "0.0.0.0"].includes(host) || host.endsWith(".local")) return true;
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(host)) return false;
  const [a, b] = host.split(".").map(Number);
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** Fills in the scheme and API version path so only a host is required. */
export function normalizeBaseUrl(raw: string, protocol: string): string {
  const value = raw.trim();
  if (!value) return "";
  const needsScheme = !value.includes("://");
  let url: URL;
  try {
    url = new URL(needsScheme ? `https://${value}` : value);
  } catch {
    return value;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return value;
  // Reparse rather than switching protocol in place (URL strips default ports).
  if (needsScheme && isLocalHost(url.hostname)) url = new URL(`http://${value}`);
  url.search = "";
  url.hash = "";

  let path = url.pathname.replace(/\/+$/, "");
  const suffixes = ENDPOINT_SUFFIXES[protocol] ?? [];
  for (;;) {
    let stripped = false;
    for (const suffix of suffixes) {
      if (path.endsWith(suffix)) {
        path = path.slice(0, -suffix.length).replace(/\/+$/, "");
        stripped = true;
        break;
      }
    }
    if (!stripped) break;
  }
  if (protocol === "gemini" || protocol === "gemini_images") {
    const index = path.indexOf("/models");
    if (index >= 0) path = path.slice(0, index);
  }

  const version =
    protocol === "gemini" || protocol === "gemini_images" ? "v1beta" : "v1";
  const last = (path.split("/").pop() ?? "").toLowerCase();
  const incompleteVersion =
    last === "v" ||
    (version === "v1beta" && ["v1b", "v1be", "v1bet"].includes(last));
  if (incompleteVersion) {
    const index = path.lastIndexOf("/");
    path = index >= 0 ? `${path.slice(0, index)}/${version}` : `/${version}`;
  }

  const hasVersion = path.split("/").some(isVersionSegment);
  if (protocol !== "ollama" && !hasVersion) {
    path = path ? `${path}/${version}` : `/${version}`;
  }
  url.pathname = path || "/";
  return url.toString().replace(/\/+$/, "");
}

/** Local-only hint: an explicit endpoint beats the brand in its hostname. Never infer from a model ID. */
export function suggestChatProtocol(raw: string, selected: string): string | null {
  if (!raw.trim()) return null;
  let url: URL;
  try { url = new URL(raw.includes("://") ? raw.trim() : `https://${raw.trim()}`); }
  catch { return null; }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
  const path = url.pathname.replace(/\/+$/, "");
  const host = url.hostname;
  let protocol: string | undefined;
  if (path.endsWith("/chat/completions") || path.endsWith("/v1beta/openai")) protocol = "openai_chat";
  else if (path.endsWith("/responses")) protocol = "openai_responses";
  else if (path.endsWith("/messages")) protocol = "anthropic";
  else if (/\/models\/[^/]+:(streamGenerateContent|generateContent)$/.test(path)) protocol = "gemini";
  else if (/\/api\/(chat|tags)$/.test(path)) protocol = "ollama";
  else if (["", "/v1", "/v1beta"].includes(path)) {
    if (host === "api.anthropic.com") protocol = "anthropic";
    else if (host === "generativelanguage.googleapis.com") protocol = "gemini";
    else if (host === "api.openai.com" && !["openai_chat", "openai_responses"].includes(selected)) protocol = "openai_responses";
    else if (host === "api.deepseek.com") protocol = "openai_chat";
    else if (!path && ["localhost", "127.0.0.1", "[::1]"].includes(host) && url.port === "11434") protocol = "ollama";
  }
  return protocol && protocol !== selected ? protocol : null;
}

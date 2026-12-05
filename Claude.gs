/**
 * Claude.gs — the bot's "brain" calls. Replaces lead_extractor.py's Anthropic
 * SDK usage with direct HTTPS calls to the Anthropic Messages API via
 * UrlFetchApp. Same models and prompts as the prototype; every call is
 * cleared and metered by Guard.gs (kill switch, daily cap, breaker).
 *
 * Your API key lives in Script Properties (never in this code):
 *   ANTHROPIC_API_KEY = sk-ant-...
 * Set it once via Setup.gs > "Store API key" or File > Project settings >
 * Script Properties.
 */

// Change these in ONE place if Anthropic renames a model.
var MODEL_HAIKU = "claude-haiku-4-5-20251001";  // extraction/classification (cheap)
var MODEL_SONNET = "claude-sonnet-4-6";         // anything the lead will read

// HTTP statuses worth one more try in this run (rate limit, overload, server error, timeout).
var RETRIABLE_STATUS = [408, 409, 429, 500, 502, 503, 504, 529];
// Statuses that mean the setup is wrong (bad key, no access, retired or unknown
// model). Retrying can't help, so AutoMyMail pauses and alerts instead.
var SETUP_ERROR_STATUS = [401, 403, 404];

function getApiKey_() {
  var key = PropertiesService.getScriptProperties().getProperty("ANTHROPIC_API_KEY");
  if (!key) {
    guardPause_("ANTHROPIC_API_KEY is not set. Run storeApiKey() in Setup.gs, then resumeAutoMyMail().");
    throw ammError_("fatal", "ANTHROPIC_API_KEY is not set");
  }
  return key;
}

/**
 * Calls the Anthropic Messages API, with the system prompt marked for
 * prompt caching. Every attempt is cleared by Guard first (kill switch and
 * daily cap) and every response's usage is recorded against the cap.
 *
 * Failures throw an error with a kind (see ammError_ in Guard.gs):
 * - 401/403/404 or no key: pause AutoMyMail and alert ("fatal").
 * - 408/409/429/5xx/529 or a network error: wait (Retry-After, 2-8 s) and
 *   try once more; if that fails too, "retriable" (next run tries again).
 * - any other 4xx, or a refusal: "item" (this email's problem).
 * - BREAKER_THRESHOLD errors in a row: pause and alert ("fatal").
 */
function callClaude_(systemPrompt, userContent, model, maxTokens) {
  var payload = {
    model: model,
    max_tokens: maxTokens,
    system: [{ type: "text", text: systemPrompt, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: userContent }]
  };
  var inputChars = systemPrompt.length + String(userContent).length;
  var apiKey = getApiKey_();
  var lastError = null;

  for (var attempt = 1; attempt <= 2; attempt++) {
    guardAllow_(model, inputChars, maxTokens); // throws "blocked" if paused or over the cap

    var resp;
    try {
      resp = UrlFetchApp.fetch("https://api.anthropic.com/v1/messages", {
        method: "post",
        contentType: "application/json",
        muteHttpExceptions: true,
        headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        payload: JSON.stringify(payload)
      });
    } catch (e) {
      // Network failure or timeout: no HTTP status at all.
      var netSummary = "network error calling the Anthropic API: " + e.message;
      if (guardRecordApiError_(netSummary)) throw ammError_("fatal", netSummary);
      lastError = ammError_("retriable", netSummary);
      if (attempt < 2) { Utilities.sleep(2000); continue; }
      throw lastError;
    }

    var code = resp.getResponseCode();
    if (code >= 200 && code < 300) {
      var data = JSON.parse(resp.getContentText());
      guardRecordUsage_(model, data.usage);
      if (data.stop_reason === "refusal") {
        throw ammError_("item", "the model declined to process this email (stop_reason: refusal)");
      }
      var text = (data.content || [])
        .filter(function (b) { return b.type === "text"; })
        .map(function (b) { return b.text; })
        .join("");
      return { text: text, stopReason: data.stop_reason, usage: data.usage };
    }

    var summary = "Anthropic API HTTP " + code + ": " + apiErrorMessage_(resp);
    if (SETUP_ERROR_STATUS.indexOf(code) !== -1) {
      guardPause_(summary + ". Check ANTHROPIC_API_KEY in Script Properties and the model IDs in Claude.gs.");
      throw ammError_("fatal", summary);
    }
    if (guardRecordApiError_(summary)) throw ammError_("fatal", summary);
    if (RETRIABLE_STATUS.indexOf(code) === -1) {
      // 400 (bad request, spend limit reached), 413 (too large), etc.
      throw ammError_("item", summary);
    }
    lastError = ammError_("retriable", summary);
    if (attempt < 2) { Utilities.sleep(retryDelayMs_(resp)); continue; }
  }
  throw lastError;
}

/** The API's own error message, short, without echoing the request. */
function apiErrorMessage_(resp) {
  var text = "";
  try { text = resp.getContentText(); } catch (e) { return "(no body)"; }
  try {
    var err = JSON.parse(text).error;
    if (err) return (err.type || "error") + ": " + String(err.message || "").slice(0, 200);
  } catch (e) { /* not JSON */ }
  return String(text).slice(0, 200);
}

/** Honors Retry-After when present, clamped to 2-8 seconds. */
function retryDelayMs_(resp) {
  var headers = {};
  try { headers = resp.getHeaders() || {}; } catch (e) { /* ignore */ }
  var raw = headers["Retry-After"] || headers["retry-after"];
  var secs = Number(raw);
  if (!isFinite(secs) || secs <= 0) return 2000;
  return Math.min(8000, Math.max(2000, Math.round(secs * 1000)));
}

/**
 * Claude occasionally wraps JSON in ```json fences despite being told not
 * to. Strip defensively so a stray fence doesn't fail JSON.parse.
 * (Port of lead_extractor._strip_markdown_fence)
 */
function stripMarkdownFence_(text) {
  text = text.trim();
  if (text.indexOf("```") === 0) {
    text = text.slice(3);
    if (text.toLowerCase().indexOf("json") === 0) text = text.slice(4);
    if (text.lastIndexOf("```") === text.length - 3) text = text.slice(0, -3);
    text = text.trim();
  }
  return text;
}

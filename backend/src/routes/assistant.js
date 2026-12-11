"use strict";
/**
 * AI career assistant API (the chat widget in the corner of every student page).
 * The conversation lives in the student's browser tab; each request sends the recent turns, so
 * nothing is stored on the server. The AI key stays on the server like every other AI feature.
 */
const { studentRequired } = require("../lib/router");
const { HttpError } = require("../lib/http");
const { profileForAi } = require("../services/profileContext");

module.exports = function assistantRoutes({ router, models, ai }) {
  const { route } = router;

  /** Keep only well-formed turns: [{role: "user"|"assistant", text}], the most recent ones. */
  function cleanHistory(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((t) => t && typeof t === "object" && ["user", "assistant"].includes(t.role) && typeof t.text === "string" && t.text.trim())
      .slice(-ai.MAX_CHAT_TURNS)
      .map((t) => ({ role: t.role, text: t.text.trim().slice(0, 2000) }));
  }

  route("POST", "/api/assistant/chat", studentRequired, async (req, res) => {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message) throw new HttpError(422, "Please type a message first.", { retryable: false });
    if (message.length > ai.MAX_CHAT_MESSAGE) {
      throw new HttpError(422, `Messages are limited to ${ai.MAX_CHAT_MESSAGE} characters.`, { retryable: false });
    }
    try {
      const result = await ai.chatWithAssistant(message, cleanHistory(body.history), await profileForAi(models, req.user), req.user.id);
      return res.json({ ok: true, ...result });
    } catch (e) {
      if (!(e instanceof ai.AIServiceError)) throw e;
      throw new HttpError(503, e.message, { retryable: e.retryable });
    }
  });
};

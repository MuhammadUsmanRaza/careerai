/* CareerAI — interactive mock interview chat.
 * Talks to the server:  POST /interview/<id>/answer  {question_id, answer}
 * All AI calls happen on the server; no API key ever reaches the browser. */
(function () {
  "use strict";
  const data = JSON.parse(document.getElementById("interviewData").textContent);
  const chat = document.getElementById("chatWindow");
  const form = document.getElementById("answerForm");
  const input = document.getElementById("answerInput");
  const sendBtn = document.getElementById("sendBtn");
  const errorBox = document.getElementById("chatError");
  const charCount = document.getElementById("charCount");
  const esc = (t) => window.CareerAI.escape(t);
  let questionId = data.questionId;
  let busy = false;
  const scores = data.scores.slice();

  function scrollDown() { chat.scrollTop = chat.scrollHeight; }
  function scoreClass(s) { return s >= 75 ? "success" : s >= 50 ? "warning" : "danger"; }

  function append(html) {
    const wrap = document.createElement("div");
    wrap.innerHTML = html;
    const node = wrap.firstElementChild;
    chat.appendChild(node);
    scrollDown();
    return node;
  }

  function userBubble(text) {
    return `<div class="msg user"><div class="avatar">${esc(data.initials)}</div>
      <div><div class="meta text-end">Your answer</div><div class="bubble">${esc(text)}</div></div></div>`;
  }

  function questionBubble(q) {
    const type = q.type ? q.type.charAt(0).toUpperCase() + q.type.slice(1) : "";
    return `<div class="msg ai"><div class="avatar"><i class="bi bi-robot"></i></div>
      <div><div class="meta">Question ${q.number} · ${esc(type)}</div><div class="bubble">${esc(q.text)}</div></div></div>`;
  }

  function feedbackBubble(ev) {
    const improvements = (ev.improvements || []).map((i) => `<li>${esc(i)}</li>`).join("");
    return `<div class="msg ai"><div class="avatar"><i class="bi bi-clipboard-check"></i></div>
      <div class="flex-grow-1"><div class="meta">AI feedback</div><div class="feedback-card">
        <div class="d-flex justify-content-between align-items-center"><strong>Answer score</strong>
          <span class="badge bg-${scoreClass(ev.score)} fs-6">${ev.score}/100</span></div>
        <div class="criteria">
          <div>Technical <strong>${ev.technical}</strong></div><div>Relevance <strong>${ev.relevance}</strong></div>
          <div>Problem solving <strong>${ev.problem_solving}</strong></div><div>Communication <strong>${ev.communication}</strong></div>
          <div>Confidence <strong>${ev.confidence}</strong></div></div>
        <div class="small mb-2">${esc(ev.feedback)}</div>
        ${improvements ? `<div class="small fw-semibold">How to improve:</div><ul class="small mb-0 ps-3">${improvements}</ul>` : ""}
      </div></div></div>`;
  }

  const typingHtml = `<div class="msg ai" id="typing"><div class="avatar"><i class="bi bi-robot"></i></div>
    <div><div class="bubble"><span class="typing"><span></span><span></span><span></span></span>
    <span class="small text-muted ms-2">Evaluating your answer…</span></div></div></div>`;

  function setBusy(state) {
    busy = state;
    sendBtn.disabled = state || !questionId;
    input.disabled = state || !questionId;
    sendBtn.querySelector("span").textContent = state ? "Evaluating…" : "Submit answer";
  }

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.classList.remove("d-none");
  }

  function updateProgress(answered) {
    document.getElementById("answeredCount").textContent = answered;
    document.getElementById("progressBar").style.width = Math.round((100 * answered) / data.total) + "%";
    const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : "—";
    document.getElementById("runningAvg").textContent = avg;
    const finish = document.getElementById("finishEarlyBtn");
    if (finish) finish.disabled = answered === 0;
  }

  input.addEventListener("input", () => { charCount.textContent = input.value.length; });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (busy || !questionId) return;
    const answer = input.value.trim();
    if (answer.length < 2) { showError("Please type an answer before submitting."); return; }
    errorBox.classList.add("d-none");

    const userNode = append(userBubble(answer));
    const typing = append(typingHtml);
    setBusy(true);
    try {
      const res = await window.CareerAI.postJSON(data.answerUrl, { question_id: questionId, answer });
      typing.remove();
      input.value = ""; charCount.textContent = "0";
      append(feedbackBubble(res.evaluation));
      scores.push(res.evaluation.score);
      updateProgress(res.progress.answered);

      if (res.next_question) {
        questionId = res.next_question.id;
        append(questionBubble(res.next_question));
        document.getElementById("progressLabel").textContent = `Question ${res.next_question.number} of ${data.total}`;
        setBusy(false);
        input.focus();
      } else {
        questionId = null;
        setBusy(false);
        const note = res.report_error
          ? `Your scores are saved, but the written report could not be generated (${esc(res.report_error)}). You can retry from the results page.`
          : "Interview complete! Your final performance report is ready.";
        append(`<div class="msg ai"><div class="avatar"><i class="bi bi-trophy"></i></div><div><div class="bubble">
          ${note}<div class="mt-2"><a class="btn btn-primary btn-sm" href="${res.results_url}">View results</a></div></div></div></div>`);
        if (!res.report_error) setTimeout(() => { window.location.href = res.results_url; }, 2500);
      }
    } catch (err) {
      typing.remove();
      userNode.remove();          // nothing was saved — let the user edit and resend
      setBusy(false);
      showError(err.message + (err.retryable ? " Your answer is still in the box — press Submit to retry." : ""));
      if (err.status === 409) setTimeout(() => window.location.reload(), 2000);
    }
  });

  scrollDown();
  if (questionId) input.focus();
})();

import { scoreClass } from "../../lib/format";

/** Stored (or just received) AI evaluation for one answered question. Expects InterviewAnswer fields. */
export default function Feedback({ answer }) {
  return (
    <div className="msg ai">
      <div className="avatar"><i className="bi bi-clipboard-check" /></div>
      <div className="flex-grow-1">
        <div className="meta">AI feedback</div>
        <div className="feedback-card">
          <div className="d-flex justify-content-between align-items-center">
            <strong>Answer score</strong><span className={`badge bg-${scoreClass(answer.score)} fs-6`}>{answer.score}/100</span>
          </div>
          <div className="criteria">
            <div>Technical <strong>{answer.technical_score}</strong></div>
            <div>Relevance <strong>{answer.relevance_score}</strong></div>
            <div>Problem solving <strong>{answer.problem_solving_score}</strong></div>
            <div>Communication <strong>{answer.communication_score}</strong></div>
            <div>Confidence <strong>{answer.confidence_score}</strong></div>
          </div>
          <div className="small mb-2">{answer.feedback}</div>
          {(answer.improvements || []).length > 0 && (
            <>
              <div className="small fw-semibold">How to improve:</div>
              <ul className="small mb-0 ps-3">{answer.improvements.map((i) => <li key={i}>{i}</li>)}</ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** The evaluation returned by POST /answer uses short criterion names; convert it to the stored shape. */
export function evaluationToAnswer(text, ev) {
  return {
    answer_text: text, score: ev.score, technical_score: ev.technical, communication_score: ev.communication,
    relevance_score: ev.relevance, problem_solving_score: ev.problem_solving, confidence_score: ev.confidence,
    feedback: ev.feedback, strengths: ev.strengths, improvements: ev.improvements,
  };
}

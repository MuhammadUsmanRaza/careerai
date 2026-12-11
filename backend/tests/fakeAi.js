"use strict";
/**
 * Stand-in for the OpenAI client in tests: answers each prompt with a fixed, valid JSON reply.
 * No network calls are made. `fake.fail = new Error(...)` makes the next calls throw.
 */
function reply(prompt) {
  if (prompt.includes("CareerAI Assistant")) {
    return { reply: "Focus on SQL and Docker next.\n- Build one small project\n- Practise an interview",
      links: [{ path: "/interview" }, { path: "https://evil.example" }, { path: "/jobs/skill-gap" }, { path: "/interview" }],
      suggestions: ["Which projects should I build?", "How do I prepare for interviews?"] };
  }
  if (prompt.includes("final performance report")) {
    return { summary: "Solid answers overall.", strengths: ["Clear"], weaknesses: ["Brief"], improvement_areas: ["Add examples"], study_topics: ["SQL joins"] };
  }
  if (prompt.includes("Evaluate ONLY")) {
    const out = { evaluation: { technical: 80, communication: 70, relevance: 90, problem_solving: 60, confidence: 75,
      feedback: "Good answer.", strengths: ["Relevant"], improvements: ["Give an example"] } };
    out.next_question = prompt.includes('"next_question": null') ? null : { question: "Explain list comprehensions.", type: "technical" };
    return out;
  }
  if (prompt.includes('"careers"')) {
    return { careers: [{ title: "Backend Developer", match_score: 82, reason: "Python skills.", required_skills: ["Python", "SQL", "Docker"],
      skills_to_develop: ["Docker"], resources: ["Docker tutorial"], outlook: "Strong demand." }] };
  }
  if (prompt.includes('"stages"')) {
    return { summary: "A 3-stage plan.", stages: {
      beginner: [{ title: "Learn Git", description: "Basics", skill: "Git", weeks: 2, resources: ["Pro Git"] }],
      intermediate: [{ title: "Build an API", description: "Flask", skill: "REST APIs", weeks: 3, resources: [] }],
      advanced: [] } };
  }
  if (prompt.includes('"suggestion"')) return { suggestion: "Built a web app used by 50 students.", notes: ["Keep it short"] };
  if (prompt.includes("DEMONSTRATED")) return { skills: [{ name: "Teamwork", category: "soft", evidence: "Led a team" }] };
  if (prompt.includes("overall_score")) {
    return { overall_score: 72, summary: "A good resume.", section_scores: { content: 70, skills: 75, formatting: 80, impact: 60 },
      strengths: ["Clear layout"], weaknesses: ["Few metrics"], missing_skills: ["Docker"], improvements: ["Add numbers"],
      recommended_roles: [{ title: "Junior Python Developer", reason: "Python projects", fit_score: 80 }], detected_skills: ["Python", "SQL", "Git"] };
  }
  return { question: "Tell me about a Python project you built.", type: "technical" };
}

function createFakeOpenAI() {
  const fake = {
    calls: [],
    fail: null,
    chat: {
      completions: {
        create: async ({ messages }) => {
          const prompt = messages[messages.length - 1].content;
          fake.calls.push(prompt);
          if (fake.fail) throw fake.fail;
          return { choices: [{ finish_reason: "stop", message: { content: JSON.stringify(reply(prompt)) } }] };
        },
      },
    },
  };
  return fake;
}

module.exports = { createFakeOpenAI, reply };

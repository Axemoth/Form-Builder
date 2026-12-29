import type { AiSuiteProposal } from "./review2";

export function needsReviewerAccess(role: string, title: string) {
  const restricted = /\b(judg(?:e|es|ing)|reviewers?|evaluators?|assessors?|interviewers?|recruiters?|approvers?|admins?|panelists?|jury|staff|rubric|scoring)\b/i;
  return restricted.test([role,title].join(" ").replace(/[_-]/g," "));
}

export function protectSuite(suite: AiSuiteProposal): AiSuiteProposal {
  const stages = new Map(suite.stages.map(s => [s.stageKey,s]));
  return { ...suite, edges: suite.edges.map(edge => {
    const from = stages.get(edge.fromKey);
    const to = stages.get(edge.toKey);
    if (!from || !to || needsReviewerAccess(from.role,from.title) || needsReviewerAccess(to.role,to.title))
      return { ...edge, autoRedirect:false, handoffFields:[] };
    const handoffFields = edge.handoffFields.filter(key =>
      from.questions.some(q => q.key === key && to.questions.some(t => t.key === key && t.type === q.type)));
    return { ...edge, handoffFields };
  }) };
}

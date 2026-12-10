// The words for a pull request's stage and what holds it up: full words for
// sentences (tooltips, TAD-OHW, the attention queue) and short ones for the
// mission board's narrow column. No imports, so tests can load it.
export const PR_STAGE = { 1: "draft", 2: "in review", 3: "approved", 4: "mergeable" };
export const PR_STAGE_SHORT = { 1: "draft", 2: "review", 3: "approved", 4: "ready" };
export const PR_TROUBLE = { conflicts: "merge conflicts", changes: "changes requested", checks: "checks failing" };
export const PR_TROUBLE_SHORT = { conflicts: "conflicts", changes: "changes", checks: "checks" };

importScripts('solver.js');
onmessage = ({ data }) => {
  try { postMessage({ id: data.id, plan: GradeSolver.plan(data.cards, data.options), score: GradeSolver.score(data.cards) }); }
  catch (e) { postMessage({ id: data.id, error: String(e?.message ?? e) }); }
};

// 2단계: 대화 전에 문제를 서로 모르게 두 번 풀고 답을 비교한다.
// 결과(정답 풀이)는 잠근 상태로 폰에 돌려준다. 서버에는 남기지 않는다.
// 여기서 무료 문제 1회를 쓴다(선생님 쪽 오류로 실패하면 돌려준다).
import { askJSON, onlyPost, sendError, seal, MOCK } from "./_lib.js";
import { solveSystem, SOLVE_SCHEMA, COMPARE_SYSTEM, COMPARE_SCHEMA } from "./_prompts.js";
import { langOf, say } from "./_i18n.js";
import { requireUser, useCredit, refundCredit, countUse, creditsOf, noCredits, dailyFull } from "./_auth.js";
import crypto from "node:crypto";

const MAX_PROBLEM = 4000;

export default async function handler(req, res) {
  if (!onlyPost(req, res)) return;
  const problem = String(req.body?.problem || "").trim();
  // 화면에 다시 그린 그림이 있으면 그 안의 이름들(선생님이 ⟦선분 AB⟧로 짚을 수 있게)
  const figure = String(req.body?.figure || "").slice(0, 600);
  // "📄 답만 보기" 탭: 대화 없이 풀이와 답을 바로 돌려준다(같은 두 번 풀기 결과를 그대로 보여 줌)
  const answerOnly = req.body?.answerOnly === true;
  if (!problem || problem.length > MAX_PROBLEM) {
    return res.status(400).json({ error: say(req, "badProblem") });
  }
  const user = await requireUser(req, res);
  if (!user) return;
  // 이 문제는 시작할 때의 언어로 끝까지 대화한다(잠긴 상자에 같이 넣는다)
  const lang = langOf(req);
  const ticket = await useCredit(user);
  if (ticket === "credits") return noCredits(res);
  if (ticket === "daily") return dailyFull(res);
  try {
    let check;
    if (MOCK) {
      const s = { solvable: true, issue: "", final_answer: "x = 11", steps: "1. 3x - 6 = 2x + 5\n2. x = 11", key_idea: "괄호를 먼저 풀고 x끼리 모은다" };
      check = { agree: !problem.includes("다름"), solutions: [s, { ...s, final_answer: "x = 1" }] };
    } else {
      const solveOnce = () =>
        askJSON({
          system: solveSystem(lang),
          schema: SOLVE_SCHEMA,
          effort: "high",
          messages: [{ role: "user", content: problem }],
        });
      const solutions = await Promise.all([solveOnce(), solveOnce()]);
      let agree = false;
      if (solutions.every((s) => s.solvable)) {
        const verdict = await askJSON({
          system: COMPARE_SYSTEM,
          schema: COMPARE_SCHEMA,
          effort: "low",
          maxTokens: 4000,
          messages: [
            {
              role: "user",
              content: `문제: ${problem}\n\n풀이 1 최종 답: ${solutions[0].final_answer}\n풀이 1: ${solutions[0].steps}\n\n풀이 2 최종 답: ${solutions[1].final_answer}\n풀이 2: ${solutions[1].steps}`,
            },
          ],
        });
        agree = verdict.same;
      }
      check = { agree, solutions };
    }
    // 아이 화면에는 "확인됨/확인 필요"만 알려 준다.
    await countUse(user);
    const pid = crypto.randomBytes(8).toString("hex"); // 통계를 한 문제에 한 번만 남기려고
    const out = { agree: check.agree, sealed: seal({ problem, check, figure, user: user.id, pid, lang }), credits: await creditsOf(user) };
    if (answerOnly) out.solution = openSolution(check);
    res.json(out);
  } catch (err) {
    await refundCredit(user).catch(() => {});
    sendError(res, err);
  }
}

// 두 번 푼 답이 같으면 하나만, 다르면 둘 다 보여 주고 화면에서 "확인 필요"라고 솔직히 말한다
function openSolution({ agree, solutions = [] }) {
  const pick = (s) => ({ answer: s?.final_answer || "", steps: s?.steps || s?.issue || "", key: s?.key_idea || "" });
  return { agree: Boolean(agree), solutions: agree ? [pick(solutions[0])] : solutions.filter(Boolean).map(pick) };
}

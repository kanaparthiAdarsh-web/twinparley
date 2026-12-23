// The three ways of working being compared. Codex always writes the code.
const obj = props => ({ type: 'object', properties: props, required: Object.keys(props), additionalProperties: false })
const list = items => ({ type: 'array', items })
const str = { type: 'string' }, bool = { type: 'boolean' }

export const PLAN = obj({ plan: list(str), risks: list(str) })
export const OPINION = obj({ agree: bool, objections: list(str) })
export const REPLY = obj({ agree: bool, plan: list(str), disputes: list(str) })
export const REVIEW = obj({ findings: list(obj({ problem: str, example: str })) })

export const MAX_ROUNDS = 3
const lines = a => a.map(s => `- ${s}`).join('\n') || '- none'
const BRIEF = 'Be brief. No praise.'
const REAL = 'Report only real failures against the task, each with a concrete input and the wrong result. If there are none, return an empty list. Do not report style.'

const implement = (task, extra = '') =>
  `${task}\n${extra}\nDo the work now in the current folder. Test it yourself before you finish. ${BRIEF}`

async function review({ claude, codex }, task) {
  const { findings } = await claude(
    `Another engineer changed the code in the current folder for the task below. Read the code and look for mistakes.\n\n${task}\n\n${REAL}`, REVIEW)
  if (findings.length) {
    await codex(`An independent reviewer reported these problems. Check each one yourself. Fix the real ones and ignore the wrong ones.\n${
      lines(findings.map(f => `${f.problem} Example: ${f.example}`))}\n${BRIEF}`)
  }
  return findings.length
}

export const ways = {
  // One agent, then it checks its own work.
  async alone({ codex }, task) {
    await codex(implement(task))
    await codex(`Review your own work against the task as if someone else wrote it. ${REAL.split('.')[0]}. Fix every real problem you find. ${BRIEF}`)
    return {}
  },

  // One agent works, the other reviews without seeing its reasoning.
  async review(agents, task) {
    await agents.codex(implement(task))
    return { findings: await review(agents, task) }
  },

  // Both plan separately, debate the differences, then work and review as above.
  async debate(agents, task) {
    const ask = `${task}\n\nDo not change any files yet. Give a short plan and the risks most likely to be missed. ${BRIEF}`
    const [mine, theirs] = await Promise.all([agents.codex(ask, PLAN), agents.claude(ask, PLAN)])
    let plan = mine.plan, rounds = 0, agreed = false
    let opinion = await agents.claude(
      `Your partner planned the same task separately:\n${lines(plan)}\nTheir risks:\n${lines(mine.risks)}\n` +
      `Object only where following their plan would produce a wrong result. ${BRIEF}`, OPINION)
    while (!(agreed = opinion.agree || !opinion.objections.length) && rounds < MAX_ROUNDS) {
      rounds++
      const reply = await agents.codex(
        `Your partner objects to your plan:\n${lines(opinion.objections)}\n` +
        `Accept what is right and update the plan. Dispute what is wrong, with a reason. Do not change files yet. ${BRIEF}`, REPLY)
      plan = reply.plan
      if ((agreed = reply.agree || !reply.disputes.length)) break
      if (rounds === MAX_ROUNDS) break
      opinion = await agents.claude(
        `Your partner's updated plan:\n${lines(plan)}\nThey dispute:\n${lines(reply.disputes)}\n` +
        `Keep an objection only if you still believe the result would be wrong. ${BRIEF}`, OPINION)
    }
    await agents.codex(implement(task, `\nAgreed plan:\n${lines(plan)}\nRisks your partner raised:\n${lines(theirs.risks)}\n`))
    return { rounds, agreed, findings: await review(agents, task) }
  },
}

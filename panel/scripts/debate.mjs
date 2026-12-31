// Two agents answer separately, then talk only about what they disagree on. At most three rounds.
const obj = props => ({ type: 'object', properties: props, required: Object.keys(props), additionalProperties: false })
const str = { type: 'string' }, bool = { type: 'boolean' }
const ANSWER = obj({ answer: str, risks: { type: 'array', items: str } })
const OPINION = obj({ agree: bool, objection: str })
const REPLY = obj({ accept: bool, answer: str, dispute: str })
export const ROUNDS = 3
// Fewer words, never fewer facts: a lost "not" costs more than the tokens it saves.
export const TERSE = 'Write short: answer first, no greeting, praise, recap or filler. Keep every fact, number, path, error text and every "not" exact. If you are not sure of a fact, say so.'
const BRIEF = `At most 120 words in total. ${TERSE}`
const short = s => (s.length > 300 ? s.slice(0, 297) + '...' : s)

// `lead` proposes and `other` questions. Each is ask(prompt, schema) returning { data }.
export async function talkItOver(question, lead, other, onClash = () => {}) {
  const first = `Question for you and your partner, another AI agent. Look at the project files only if you need to. Change nothing.\n\n${question}\n\n${BRIEF}`
  const [mine, theirs] = (await Promise.all([lead(first, ANSWER), other(first, ANSWER)])).map(r => r.data)
  let answer = mine.answer, rounds = 0, agreed = false
  let view = (await other(`Your partner answered the same question:\n${answer}\nRisks they see: ${mine.risks.join('; ') || 'none'}\n\nDisagree only if following their answer would give a worse result. Then say why, and what you would do instead. ${BRIEF}`, OPINION)).data
  while (!(agreed = view.agree) && rounds < ROUNDS) {
    rounds++
    onClash({ lead: short(answer), other: short(view.objection) })
    const reply = (await lead(`Your partner disagrees:\n${view.objection}\n\nAccept what is right and give your full new answer. If they are wrong, dispute it with a reason. ${BRIEF}`, REPLY)).data
    answer = reply.answer
    if ((agreed = reply.accept) || rounds === ROUNDS) break
    view = (await other(`Your partner's answer is now:\n${answer}\nThey dispute your point: ${reply.dispute}\n\nKeep disagreeing only if you still think the result would be worse. ${BRIEF}`, OPINION)).data
  }
  return { agreed, rounds, answer, objection: agreed ? '' : view.objection, risks: [...mine.risks, ...theirs.risks].slice(0, 6) }
}

const PHASES = { type: 'array', items: obj({ name: str, task: str, after: { type: 'array', items: str }, size: { type: 'string', enum: ['small', 'normal', 'top'] }, work: { type: 'array', items: str } }) }
const PLAN = obj({ plan: str, phases: PHASES })
const VIEW = obj({ understood: str, agree: bool, objection: str })
const REPLAN = obj({ plan: str, phases: PHASES, dispute: str })
export const PLAN_ROUNDS = 5

// `lead` writes a plan with phases and `other` explains it back and agrees or objects, until both agree.
// `wrong(phases)` says why phases cannot be run, or returns null. Without `other`, the lead plans alone.
export async function planTogether(goal, lead, other, wrong, onClash = () => {}) {
  let p = (await lead(`Plan this job with your partner, another AI agent. Read only the project files you need. Change nothing.

Job: ${goal}

plan: how you will do it and why, at most 100 words.
phases: the work, split. The person asked for both agents to build, and wants it fast: make every piece that can be built separately its own phase, so up to 6 run at the same time, each with its own files. Agree on shared names in the tasks instead of making one phase wait for another. Each phase opens a new session that costs tokens, so do not cut one small piece in two; a job in one piece stays one phase.
- name: short, small letters, digits and hyphens.
- task: all the worker must know, as it sees nothing else: files, exact names shared with other phases, and how to tell it is done.
- after: names of earlier phases it needs. Phases without this run at the same time, so they must not change the same lines.
- work: 2 to 5 short English searches for guides that would help, one per kind of work, with the language or tool, like "react form accessibility".
- size: you two are the bosses, workers are cheaper models. small for clear work in one or two files; normal if it needs judgement; top only for hard design, security, data loss or tricky bugs.
${TERSE}`, PLAN)).data
  let rounds = 0, view = { understood: '', agree: true, objection: '' }
  for (;;) {
    for (let i = 0, bad; (bad = wrong(p.phases)); i++) {
      if (i === 2) throw new Error(`the plan cannot be run: ${bad}`)
      p = (await lead(`These phases cannot be run: ${bad}. Give the whole corrected plan.`, REPLAN)).data
    }
    if (other) {
      const plan = `${p.plan}\nPhases:\n${p.phases.map(x => `- ${x.name} (${x.size}${x.after.length ? `, after ${x.after.join(', ')}` : ''}): ${x.task}`).join('\n')}`
      view = (await other(rounds === 0
        ? `Your partner, another AI agent, planned a job you will do together. Your partner has read the files: open one only to settle a doubt. Change nothing.

Job: ${goal}

Plan: ${plan}

understood: the plan in your own words, one or two sentences. agree: false only if following it would give a worse result, miss part of the job, or waste tokens (too many phases, or a bigger model than needed). objection: then why, and what to do instead. ${BRIEF}`
        : `The plan is now: ${plan}\n${p.dispute ? `They dispute your point: ${p.dispute}\n` : ''}\nAgree unless the result would still be worse. ${BRIEF}`, VIEW)).data
    }
    if (view.agree || rounds === PLAN_ROUNDS) break
    rounds++
    onClash({ lead: short(p.plan), other: short(view.objection) })
    p = (await lead(`Your partner understood the plan as: ${view.understood}\nThey object: ${view.objection}\n\nTake over what is right and give the whole new plan. dispute: what you did not accept and why, or an empty text. ${TERSE}`, REPLAN)).data
  }
  return { agreed: view.agree, rounds, answer: p.plan, understood: view.understood, objection: view.agree ? '' : view.objection, phases: p.phases }
}

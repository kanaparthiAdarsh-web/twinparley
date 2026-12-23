// Two agents answer separately, then talk only about what they disagree on. At most three rounds.
const obj = props => ({ type: 'object', properties: props, required: Object.keys(props), additionalProperties: false })
const str = { type: 'string' }, bool = { type: 'boolean' }
const ANSWER = obj({ answer: str, risks: { type: 'array', items: str } })
const OPINION = obj({ agree: bool, objection: str })
const REPLY = obj({ accept: bool, answer: str, dispute: str })
export const ROUNDS = 3
const BRIEF = 'Be brief and plain: at most 120 words in total. No praise. If you are not sure of a fact, say so.'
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

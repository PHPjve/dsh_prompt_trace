const segmenter = new Intl.Segmenter('zh', { granularity:'word' })
const fillers = /帮我|麻烦|能否|能不能|可以吗|请问|请(?!求)|一下|直接|顺便|尽量|最好|希望|谢谢|辛苦了|是不是|有没有|能不能|[啊呀吧呢嘛哈哦啦呗嗯吗哇]|\b(?:please|thanks|could you|can you)\b/gi
const skip = new Set('这个 那个 这些 那些 一个 一些 自己 用户 进行 可以 需要 什么 怎么 如何 以及 还有 这里 就是 然后 不要 现在 是否 我的 你的 我们 你们 他们 这个 那个 的话 这样 那样 如果 因为 所以 但是 或者 已经 没有 不是 就是 可能 应该 一下 the and you for that this with from into are was were will can could have has had not but your our its to of in on at is be as by or an'.split(' '))

// Strip common pasted material before either counting words or quoting short excerpts.
export function clean(text) {
  return String(text ?? '').replace(/```[\s\S]*?(?:```|$)|`[^`\n]+`|^\s*>.*$/gm, ' ')
    .replace(/(?:https?:\/\/|[a-z]:[\\/]|www\.)\S+|\S+@\S+|\b(?:sk-|ghp_|eyJ)[\w.-]+|[a-zA-Z0-9_-]{24,}/gi, ' ')
    .replace(/(?:api[_ -]?key|password|token|密钥|密码|验证码)\s*[:：=是]?\s*[^\s，。；]+/gi, ' ')
    .replace(/\s+/g,' ').trim()
}

export function recent(rounds, after = 0) {
  if (!Array.isArray(rounds)) return []
  return rounds.slice(-3).filter(r => Number.isFinite(r?.time) && r.time > after && r.time <= Date.now())
    .map(r => ({ time:r.time, user:clean(r.user).slice(0,140), answer:clean(r.answer).slice(-220) }))
}

export const empty = (cutoff = 0) => ({ cutoff, seen:[], count:0, length:0, words:[], tone:[] })

function hash(text) {
  let value = 2166136261
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619)
  return (value >>> 0).toString(36)
}

function normalize(state) {
  if (!state) return empty()
  if (Array.isArray(state.seen) && Array.isArray(state.words) && Array.isArray(state.tone)) return state
  return { cutoff:state.cutoff ?? 0, seen:Array.isArray(state.seen) ? state.seen : [], count:state.count ?? 0,
    length:state.length ?? 0, words:Array.isArray(state.words) ? state.words : [], tone:Array.isArray(state.tone) ? state.tone : [] }
}

function extract(lower, tones) {
  const blocked = new Set([...skip, ...tones])
  const tokens = []
  const add = word => {
    if (word.length >= 2 && word.length <= 14 && !blocked.has(word)) tokens.push(word)
  }
  const addRun = run => {
    if (run.length < 2) return
    if (run.length <= 6) return add(run)
    for (let i = 0; i + 1 < run.length; i += 2) add(run.slice(i, i + 2))
  }
  const stripped = lower.replace(fillers, ' ')
  let run = ''
  const flush = () => { addRun(run); run = '' }
  for (const { segment, isWordLike } of segmenter.segment(stripped)) {
    if (!isWordLike) { flush(); continue }
    if (/^\p{Script=Han}+$/u.test(segment)) {
      if (Array.from(segment).length === 1) { run += segment; continue }
      flush()
      if (!blocked.has(segment)) tokens.push(segment)
    } else {
      flush()
      if (/^[a-z][a-z0-9_-]*$/.test(segment)) add(segment)
    }
  }
  flush()
  return tokens
}

function rank(previous, tokens, limit) {
  // Each message gets one vote per term. Old votes halve every ~12 messages.
  const scores = new Map(previous.map(([term, score]) => [term, score * 0.945]))
  for (const term of new Set(tokens)) scores.set(term, (scores.get(term) ?? 0) + 1)
  return [...scores].filter(([,v]) => v >= 0.15).sort((a,b) => b[1]-a[1]).slice(0,limit)
}

export function learn(state, rounds) {
  state = normalize(state)
  const seen = new Set(state.seen)
  let next = state
  let changed = false
  for (const { user, time } of recent(rounds, state.cutoff)) {
    if (!user) continue
    const id = `${time}:${hash(user)}`
    if (seen.has(id)) continue
    seen.add(id)
    changed = true
    next = { ...next, seen:[...seen].slice(-32) }
    if (/^[/@]/.test(user)) continue
    const tone = user.toLowerCase().match(fillers) ?? []
    const tokens = extract(user.toLowerCase(), tone)
    const count = Math.min(next.count + 1, 20)
    next = { cutoff:state.cutoff, seen:[...seen].slice(-32), count,
      length:next.length + (user.length - next.length) / count,
      words:rank(next.words, tokens, 48), tone:rank(next.tone, tone, 20) }
  }
  return changed ? next : state
}

export function profile(state) {
  const top = (rows, n) => rows.filter(([,score]) => score > 1.05).slice(0,n).map(([word]) => word)
  const current = normalize(state)
  return { words:top(current.words,8), tone:top(current.tone,6), typicalChars:Math.round(current.length) }
}

export async function openMemory(ctx) {
  const unit = await ctx.storage.backend.get('json').kv.open({ name:'prompt_pilot_style', version:1, tables:[], hasGlobal:true })
  let queue = Promise.resolve()
  ctx.effect(() => async () => { await queue; await unit.close() })
  let state = normalize((await unit.loadAll()).global)
  return (rounds, clear = false) => {
    const job = queue.then(async () => {
      const next = clear ? empty(Date.now()) : learn(state, rounds)
      if (next !== state) { await unit.setGlobal(next); state = next }
      return state
    })
    queue = job.catch(() => {})
    return job
  }
}

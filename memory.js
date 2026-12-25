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

const VOICE_WEIGHT_MAX = 200
const VOICE_REPLACE_EVERY = 12
export const emptyVoice = () => ({
  samples:0, phase:0, averageChars:0, variationChars:0, questionRate:0, endPunctRate:0,
  emojiRate:0, mixedRate:0, politeRate:0, exemplars:[],
})
export const empty = (cutoff = 0) => ({ cutoff, seen:[], count:0, length:0, words:[], tone:[], voice:emptyVoice() })
export const MAX_WORKSPACES = 100

function hash(text) {
  let value = 2166136261
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619)
  return (value >>> 0).toString(36)
}

function normalizeVoice(voice) {
  const numeric = ['samples','phase','averageChars','variationChars','questionRate','endPunctRate','emojiRate','mixedRate','politeRate']
  if (voice && typeof voice === 'object' && numeric.every(key => Number.isFinite(voice[key]))
    && Array.isArray(voice.exemplars)) return voice
  const base = emptyVoice()
  if (!voice || typeof voice !== 'object') return base
  const exemplars = Array.isArray(voice.exemplars)
    ? voice.exemplars.filter(item => item && Number.isInteger(item.bucket) && item.bucket >= 0 && item.bucket <= 2 && typeof item.text === 'string' && item.text)
      .slice(0, 3) : []
  return { ...base, ...voice, exemplars }
}

function normalize(state) {
  if (!state || typeof state !== 'object') return empty()
  const voice = normalizeVoice(state.voice)
  if (Array.isArray(state.seen) && Array.isArray(state.words) && Array.isArray(state.tone)
    && Number.isFinite(state.cutoff) && Number.isFinite(state.count) && Number.isFinite(state.length)
    && voice === state.voice) return state
  return { cutoff:state.cutoff ?? 0, seen:Array.isArray(state.seen) ? state.seen : [], count:state.count ?? 0,
    length:state.length ?? 0, words:Array.isArray(state.words) ? state.words : [], tone:Array.isArray(state.tone) ? state.tone : [], voice }
}

export function initialRecord() {
  return { schemaVersion:2, cutoff:0, global:empty(), workspaces:{} }
}

/** Upgrade the legacy single-statistics record into a shared baseline. */
export function normalizeRecord(raw) {
  if (raw && typeof raw === 'object' && raw.schemaVersion === 2 && raw.global
    && raw.workspaces && typeof raw.workspaces === 'object' && !Array.isArray(raw.workspaces)) {
    const cutoff = Number.isFinite(raw.cutoff) ? raw.cutoff : 0
    const global = normalize(raw.global)
    const entries = Object.entries(raw.workspaces).filter(([id, state]) => id && state && typeof state === 'object')
      .map(([id, state]) => [id, normalize(state)])
    const workspaces = Object.fromEntries(entries)
    if (global === raw.global && cutoff === raw.cutoff && entries.length === Object.keys(raw.workspaces).length
      && entries.every(([id, state]) => state === raw.workspaces[id])) return raw
    return { schemaVersion:2, cutoff, global, workspaces }
  }
  if (raw && typeof raw === 'object'
    && (Array.isArray(raw.words) || Array.isArray(raw.tone) || Array.isArray(raw.seen) || Number.isFinite(raw.count))) {
    const global = normalize(raw)
    return { schemaVersion:2, cutoff:global.cutoff, global, workspaces:{} }
  }
  return initialRecord()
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
  const stripped = lower.replace(fillers, ' ').replace(/的/g, ' ')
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

/** Stable voice uses a long memory window; exemplars rotate rarely and cover short / medium / long prompts. */
function learnVoice(voice, text, tone) {
  const current = normalizeVoice(voice)
  const samples = Math.min(current.samples + 1, VOICE_WEIGHT_MAX)
  const length = Array.from(text).length
  const averageChars = current.averageChars + (length - current.averageChars) / samples
  const variationChars = current.variationChars + (Math.abs(length - averageChars) - current.variationChars) / samples
  const rate = (previous, flag) => previous + ((flag ? 1 : 0) - previous) / samples
  const lower = text.toLowerCase()
  const phase = (current.phase + 1) % VOICE_REPLACE_EVERY
  const bucket = length <= 12 ? 0 : length <= 40 ? 1 : 2
  const candidate = Array.from(text).slice(0, 120).join('')
  let exemplars = current.exemplars
  if (text.length >= 2 && !exemplars.some(item => item.text === candidate)) {
    if (!exemplars.some(item => item.bucket === bucket)) {
      exemplars = [...exemplars, { bucket, text:candidate }].sort((a, b) => a.bucket - b.bucket)
    } else if (phase === 0) {
      exemplars = exemplars.map(item => item.bucket === bucket ? { bucket, text:candidate } : item)
    }
  }
  return {
    samples, phase, averageChars, variationChars,
    questionRate:rate(current.questionRate, /[?？]|(?:吗|么|嘛|呢)[。.!！?？~～…]*$/.test(text)),
    endPunctRate:rate(current.endPunctRate, /[。.!！?？…~～]$/.test(text)),
    emojiRate:rate(current.emojiRate, /\p{Extended_Pictographic}/u.test(text)),
    mixedRate:rate(current.mixedRate, /\p{Script=Han}/u.test(text) && /[a-z]/i.test(text)),
    politeRate:rate(current.politeRate, tone.length > 0),
    exemplars,
  }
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
      words:rank(next.words, tokens, 48), tone:rank(next.tone, tone, 20),
      voice:learnVoice(next.voice, user, tone) }
  }
  return changed ? next : state
}

export function profile(state) {
  const top = (rows, n) => rows.filter(([,score]) => score > 1.05).slice(0,n).map(([word]) => word)
  const current = normalize(state)
  return { words:top(current.words,8), tone:top(current.tone,6), typicalChars:Math.round(current.length) }
}

const round3 = value => Math.round(value * 1000) / 1000

/** Aggregate slow-moving voice metrics by sample weight; current workspace exemplars are preferred. */
function mergeVoice(states, preferredState) {
  const active = states.filter(state => state.voice && state.voice.samples > 0)
  if (!active.length) return null
  const weight = active.reduce((sum, state) => sum + state.voice.samples, 0)
  const average = key => active.reduce((sum, state) => sum + state.voice[key] * state.voice.samples, 0) / weight
  const exemplars = new Map()
  const consider = item => {
    if (item && !exemplars.has(item.bucket)) exemplars.set(item.bucket, item.text)
  }
  if (preferredState?.voice?.samples > 0) preferredState.voice.exemplars.forEach(consider)
  for (const state of [...active].sort((a, b) => b.voice.samples - a.voice.samples)) {
    state.voice.exemplars.forEach(consider)
  }
  return {
    averageChars:Math.round(average('averageChars')),
    variationChars:Math.round(average('variationChars')),
    questionRate:round3(average('questionRate')),
    endPunctRate:round3(average('endPunctRate')),
    emojiRate:round3(average('emojiRate')),
    mixedRate:round3(average('mixedRate')),
    politeRate:round3(average('politeRate')),
    exemplars:[...exemplars].sort((a, b) => a[0] - b[0]).map(([, text]) => text),
  }
}

/** Shared habits are derived from active workspace statistics, not transcripts. */
function sharedMetrics(record) {
  const active = Object.values(record.workspaces).filter(state => state.count > 0)
  if (!active.length) {
    const shared = profile(record.global)
    return { ...shared, count:record.global.count, voice:mergeVoice([record.global]) }
  }
  const wordScores = new Map(), wordSpaces = new Map(), toneScores = new Map()
  let totalLength = 0, totalMessages = 0
  for (const state of active) {
    for (const [term, score] of state.words) {
      wordScores.set(term, (wordScores.get(term) ?? 0) + score)
      if (score > 0.95) wordSpaces.set(term, (wordSpaces.get(term) ?? 0) + 1)
    }
    for (const [term, score] of state.tone) toneScores.set(term, (toneScores.get(term) ?? 0) + score)
    totalLength += state.length * state.count
    totalMessages += state.count
  }
  const words = [...wordScores]
    .filter(([term, score]) => score > 1.05 && (wordSpaces.get(term) ?? 0) >= 2)
    .sort((a, b) => b[1] - a[1]).map(([term]) => term).slice(0, 8)
  const tone = [...toneScores]
    .filter(([, score]) => score > 1.05)
    .sort((a, b) => b[1] - a[1]).map(([term]) => term).slice(0, 6)
  return { words, tone, typicalChars:totalMessages ? Math.round(totalLength / totalMessages) : 0, count:totalMessages,
    voice:mergeVoice(active) }
}

/** Workspace terms come first, shared habits only fill gaps; no transcript is stored. */
export function memoryView(record, workspaceId = '') {
  record = normalizeRecord(record)
  const shared = sharedMetrics(record)
  if (!workspaceId) {
    return { words:shared.words, tone:shared.tone, typicalChars:shared.typicalChars, voice:shared.voice, scope:'global', workspaceCount:0 }
  }
  const state = record.workspaces[workspaceId]
  if (!state || state.count === 0) {
    return { words:shared.words, tone:shared.tone, typicalChars:shared.typicalChars, voice:shared.voice, scope:'shared', workspaceCount:0 }
  }
  const local = profile(state)
  const words = [...local.words, ...shared.words.filter(term => !local.words.includes(term))].slice(0, 8)
  const tone = [...local.tone, ...shared.tone.filter(term => !local.tone.includes(term))].slice(0, 6)
  let typicalChars = local.typicalChars
  if (shared.typicalChars > 0 && state.count < 3) {
    const sharedWeight = Math.min(shared.count, 20) * 0.4
    typicalChars = Math.round((state.length * state.count + shared.typicalChars * sharedWeight) / (state.count + sharedWeight))
  }
  const active = Object.values(record.workspaces).filter(item => item.count > 0)
  return { words, tone, typicalChars, voice:mergeVoice(active, state) ?? shared.voice, scope:'workspace', workspaceCount:state.count }
}

export function observe(record, rounds, workspaceId = '') {
  record = normalizeRecord(record)
  if (!Array.isArray(rounds) || !rounds.length) return record
  const global = learn(record.global, rounds)
  let workspaces = record.workspaces
  let changed = global !== record.global
  if (workspaceId) {
    const existing = workspaces[workspaceId]
    const before = existing ?? empty(record.cutoff)
    const next = learn(before, rounds)
    if (next !== before) {
      changed = true
      const entries = Object.entries(workspaces).filter(([id]) => id !== workspaceId)
      entries.push([workspaceId, next])
      workspaces = Object.fromEntries(entries.slice(-MAX_WORKSPACES))
    }
  }
  return changed ? { ...record, global, workspaces } : record
}

export function effectiveCutoff(record, workspaceId = '') {
  record = normalizeRecord(record)
  return Math.max(record.cutoff, workspaceId ? record.workspaces[workspaceId]?.cutoff ?? 0 : 0)
}

/** Clear one workspace while retaining other scopes; clearing the last scope resets the legacy baseline too. */
export function forget(record, { workspaceId = '', all = false } = {}, now = Date.now()) {
  record = normalizeRecord(record)
  if (all || !workspaceId) return { schemaVersion:2, cutoff:now, global:empty(now), workspaces:{} }
  const otherActive = Object.entries(record.workspaces).some(([id, state]) => id !== workspaceId && state.count > 0)
  if (!otherActive) return { schemaVersion:2, cutoff:now, global:empty(now), workspaces:{} }
  const entries = Object.entries(record.workspaces).filter(([id]) => id !== workspaceId)
  entries.push([workspaceId, empty(now)])
  // The aggregate record is only a cold-start baseline; clear its residual data when a workspace is removed.
  return { ...record, global:empty(now), workspaces:Object.fromEntries(entries.slice(-MAX_WORKSPACES)) }
}

/** In-memory facade used by tests and embedders; the persisted version mirrors this interface. */
export function createMemory(initial) {
  let record = normalizeRecord(initial)
  return {
    observe(rounds, workspaceId = '') { record = observe(record, rounds, workspaceId); return record },
    forget(workspaceId = '', all = false) { record = forget(record, { workspaceId, all }); return record },
    view(workspaceId = '') { return memoryView(record, workspaceId) },
    cutoff(workspaceId = '') { return effectiveCutoff(record, workspaceId) },
    snapshot() { return record },
  }
}

export async function openMemory(ctx) {
  const unit = await ctx.storage.backend.get('json').kv.open({ name:'prompt_pilot_style', version:1, tables:[], hasGlobal:true })
  let queue = Promise.resolve()
  ctx.effect(() => async () => { await queue; await unit.close() })
  let record = normalizeRecord((await unit.loadAll()).global)
  const commit = update => {
    const job = queue.then(async () => {
      const next = update(record)
      if (next !== record) { await unit.setGlobal(next); record = next }
      return record
    })
    queue = job.catch(() => {})
    return job
  }
  return {
    observe: (rounds, workspaceId = '') => commit(current => observe(current, rounds, workspaceId)),
    forget: (workspaceId = '', all = false) => commit(current => forget(current, { workspaceId, all })),
    view: (workspaceId = '') => memoryView(record, workspaceId),
    cutoff: (workspaceId = '') => effectiveCutoff(record, workspaceId),
  }
}

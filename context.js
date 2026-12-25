import { createRequire } from 'node:module'
import { join } from 'node:path'
import { clean } from './memory.js'

const plain = (message, limit) => (message?.content ?? [])
  .filter(block => block.type === 'text').map(block => block.text).join('\n').trim().slice(-limit)

export const initial = () => ({ user: '', answer: '', done: -1, time: 0, rounds:[] })

// Keep completed exchanges only. An aborted turn cannot displace a good pair.
export function fold(state, { type, data, seq, time }) {
  switch (type) {
    case 'turn/start': return { ...state, answer: '', done: -1 }
    case 'user/message': return { ...initial(), rounds:state.rounds, user: data.source?.kind && data.source.kind !== 'user' ? '' : clean(plain(data, 2000)).slice(0,140) }
    case 'assistant/message': return { ...state, answer: data.interrupted ? '' : clean(plain(data.message, 2000)).slice(-220) }
    case 'turn/end': {
      const next = { ...initial(), rounds:state.rounds }
      if (data.reason.kind !== 'completed' || !state.answer || !state.user) return next
      const row = { user:state.user, answer:state.answer, time }
      return { ...next, done:seq, time, rounds:[...state.rounds.slice(-2), row] }
    }
    default: return state
  }
}

export async function registerContext(ctx) {
  const anchor = process.env.DSH_INSTALL_DIR || (process.resourcesPath
    ? join(process.resourcesPath, 'app.asar', 'dsh') : process.cwd())
  const { z } = createRequire(join(anchor, 'package.json'))('zod')
  const row = z.object({ user:z.string(), answer:z.string(), time:z.number() })
  const schema = row.extend({ done:z.number(), rounds:z.array(row).max(3) })
  await ctx.sessionProjections.register({
    key: 'promptPilotPair', stateVersion: 2, stateSchema: schema, init: initial, apply: fold,
    wire: { summary:false, viewSchema:schema.omit({ user:true, answer:true }), view:state => state },
  })
}

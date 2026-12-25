window.__ModuleLoader__.load({
  id: '@local/prompt-pilot',
  factory(require) {
    const { createElement: h, useState, useEffect, useRef } = require('react')
    const styles = `
.pp-form select{min-width:0;width:100%;font:inherit;color:inherit;background:transparent;border:1px solid color-mix(in srgb,currentColor 20%,transparent);border-radius:8px;padding:5px}.pp-form option,.pp-form optgroup{color:CanvasText;background:Canvas}.pp-form .pp-source{flex:1;min-width:150px}
.pp-line,.pp-choices{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}
.pp-root{font-size:13px;line-height:1.5;padding:3px 8px;min-width:0;overflow-wrap:anywhere}
.pp-root button,.pp-form input{color:inherit;background:transparent;font:inherit;border:1px solid color-mix(in srgb,currentColor 20%,transparent);padding:4px 8px;border-radius:8px;min-width:0}
.pp-root button{cursor:pointer;border-color:transparent}.pp-root button:hover,.pp-root button:focus-visible,.pp-root .pp-save{background:color-mix(in srgb,currentColor 9%,transparent)}
.pp-root .pp-hint,.pp-root .pp-accept{white-space:nowrap;opacity:.8}.pp-root .pp-toggle{opacity:.75;white-space:nowrap}
.pp-root .pp-manual{margin-inline-start:auto;white-space:nowrap;border-color:color-mix(in srgb,currentColor 20%,transparent);background:color-mix(in srgb,currentColor 5%,transparent)}
.pp-root kbd{border:1px solid currentColor;border-radius:4px;padding:0 3px;font-size:11px;margin-inline-start:6px}
.pp-form{display:grid;gap:10px;padding:8px;max-height:40vh;overflow:auto}.pp-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr));gap:8px}
.pp-fields label{display:grid;gap:4px;min-width:0}.pp-form small{opacity:.78;font-size:12px}.pp-form fieldset{margin:0;padding:0;min-width:0;border:none;display:grid;gap:10px}
.pp-form input[type=checkbox]{vertical-align:middle}.pp-root button:disabled{cursor:wait;opacity:.6}`
    const visible = new Set()
    function singleEditor(root) {
      const editors = [...document.querySelectorAll('[contenteditable="true"][data-lexical-editor]')].filter(x => x.getClientRects().length)
      if (editors.length !== 1 || !root.current?.getClientRects().length) return null
      return [...visible].filter(x => x.current?.getClientRects().length).length === 1 ? editors[0] : null
    }
    const ghostTypography = [
      'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant', 'fontStretch', 'fontKerning',
      'fontFeatureSettings', 'fontOpticalSizing', 'fontVariationSettings', 'lineHeight', 'letterSpacing',
      'wordSpacing', 'textTransform', 'textIndent', 'textAlign', 'textAlignLast', 'direction', 'unicodeBidi',
      'whiteSpace', 'wordBreak', 'overflowWrap', 'tabSize', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    ]
    // The composer is a Lexical contenteditable, so the grey preview rides inside its relative grow box.
    function mountGhost(root, draft, suffix) {
      const editor = singleEditor(root)
      const grow = editor?.parentElement
      if (!editor || !grow) return
      const computed = window.getComputedStyle(editor)
      const ghost = document.createElement('div')
      ghost.dataset.promptPilotGhost = 'true'
      ghost.setAttribute('aria-hidden', 'true')
      Object.assign(ghost.style, {
        position:'absolute', top:'0', left:'0', width:'100%', height:'auto', boxSizing:'border-box', margin:'0',
        border:'none', background:'transparent', overflow:'visible', pointerEvents:'none', userSelect:'none', zIndex:'1',
        color:'transparent', whiteSpace:'pre-wrap', wordBreak:'break-word', overflowWrap:'anywhere',
      })
      for (const property of ghostTypography) ghost.style[property] = computed[property]
      if (draft) {
        const typed = document.createElement('span')
        typed.style.color = 'transparent'
        typed.textContent = draft
        ghost.append(typed)
      }
      const hint = document.createElement('span')
      hint.style.color = 'var(--dsw-alias-label-caption)'
      hint.textContent = suffix
      ghost.append(hint)
      let hiddenPlaceholder = null, priorVisibility = ''
      const hidePlaceholder = () => {
        const current = grow.querySelector('[data-composer-placeholder]')
        if (current === hiddenPlaceholder) return
        if (hiddenPlaceholder) hiddenPlaceholder.style.visibility = priorVisibility
        hiddenPlaceholder = current
        if (current) { priorVisibility = current.style.visibility; current.style.visibility = 'hidden' }
      }
      hidePlaceholder()
      const priorMinHeight = grow.style.minHeight
      grow.append(ghost)
      let disposed = false
      const measure = () => {
        if (disposed || !ghost.isConnected) return
        grow.style.minHeight = `${Math.max(editor.offsetHeight, ghost.offsetHeight)}px`
      }
      measure()
      const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
      observer?.observe(editor)
      observer?.observe(ghost)
      const placeholderWatch = new MutationObserver(() => { hidePlaceholder(); measure() })
      placeholderWatch.observe(grow, { childList:true })
      window.addEventListener('resize', measure)
      document.fonts?.ready.then(measure, () => {})
      return () => {
        disposed = true
        observer?.disconnect()
        placeholderWatch.disconnect()
        window.removeEventListener('resize', measure)
        ghost.remove()
        if (hiddenPlaceholder) hiddenPlaceholder.style.visibility = priorVisibility
        grow.style.minHeight = priorMinHeight
      }
    }
    const channel = new EventTarget()
    function Settings({ config, call, t, close, stats, setStats, workspace }) {
      const [form, set] = useState({ ...config, apiKey: '', clearKey: false })
      const [error, fail] = useState('')
      const [saving, busy] = useState(false)
      const [groups, list] = useState([])
      const [revision, refresh] = useState(0)
      const [loading, loadingList] = useState(true)
      const [loadError, report] = useState('')
      useEffect(() => {
        const abort = new AbortController()
        loadingList(true); report('')
        call('models', {}, abort.signal).then(rows => {
          if (!abort.signal.aborted) list(rows)
        }, () => { if (!abort.signal.aborted) report(t('loadError')) })
          .finally(() => { if (!abort.signal.aborted) loadingList(false) })
        return () => abort.abort()
      }, [revision])
      const missing = form.route && !groups.some(g => g.models.some(m => m.route === form.route))
      const failed = groups.filter(g => g.failed).map(g => g.name)
      function field(key, label, type = 'text', attrs = {}) {
        const check = type === 'checkbox'
        const input = h('input', { type, ...attrs, [check ? 'checked' : 'value']: form[key],
          onChange: e => set({ ...form, [key]: check ? e.target.checked : e.target.value,
            ...(key === 'baseUrl' ? { apiKey: '', clearKey: false } : {}) }) })
        return h('label', null, check ? input : null, label, check ? null : input)
      }
      async function save(event) {
        event.preventDefault()
        busy(true); fail('')
        try {
          const { route, enabled, inline, next, autoInline, delay } = form
          const auto = Boolean(inline && autoInline)
          const detail = await call('save', route ? { route, enabled, inline, next, autoInline:auto, delay:Number(delay) } : { ...form, autoInline:auto, delay:Number(delay) })
          channel.dispatchEvent(new CustomEvent('change', { detail }))
          close()
        } catch (e) { fail(e.message); busy(false) }
      }
      async function clearMemory(all) {
        const choice = all ? 'confirmForgetAll' : workspace.id ? 'confirmForgetWorkspace' : 'confirmForgetAll'
        if (!window.confirm(t(choice))) return
        busy(true); fail('')
        try { setStats(await call('forget', { all, workspaceId:workspace.id, workspaceName:workspace.name })) }
        catch (e) { fail(e.message) } finally { busy(false) }
      }
      const same = !form.route && form.baseUrl === config.baseUrl && config.hasKey
      const voice = stats?.voice && stats.voice.averageChars > 0 ? stats.voice : null
      const percent = value => Math.round(value * 100)
      return h('form', { className:'pp-form', onSubmit:save, onKeyDown:e => {
        if (e.key === 'Escape' && !e.isComposing) { e.stopPropagation(); if (!saving) close() }
      } }, h('fieldset', { disabled:saving },
        h('div', { className:'pp-line' }, h('label', { className:'pp-source' }, t('source'),
          h('select', { value:form.route, onChange:e => { fail(''); set({ ...form, route:e.target.value }) } },
            h('option', { value:'' }, t('custom')),
            missing && h('option', { value:form.route, disabled:true }, (loading ? t('loading') : t('missing')) + ' · ' + JSON.parse(form.route).join(' / ')),
            groups.filter(g => g.models.length).map(g => h('optgroup', { key:g.id, label:g.name },
              g.models.map(m => h('option', { key:m.route, value:m.route }, g.name + ' / ' + m.name)))))),
          h('button', { type:'button', disabled:loading, onClick:() => refresh(revision + 1) }, loading ? t('fetching') : t('refresh'))),
        !loading && h('small', { role:'status' }, loadError || (missing ? t('missing') + ' · ' + t('refresh') : failed.length ? t('partial') + failed.join(', ') : !groups.some(g => g.models.length) ? t('empty') : t('reuse'))),
        h('div', { className:'pp-fields' },
          !form.route && field('baseUrl', t('url'), 'url', { required:true }), !form.route && field('model', t('model'), 'text', { required:true }),
          !form.route && field('apiKey', 'API Key', 'password', { autoComplete:'new-password', disabled:form.clearKey, placeholder:same ? t('keep') : t('key') }),
          field('delay', t('delay'), 'number', { required:true, min:200, max:3000 })),
        h('div', { className:'pp-choices' }, field('enabled', t('enable'), 'checkbox'), field('inline', t('inline'), 'checkbox'),
          field('autoInline', t('autoInline'), 'checkbox', { disabled:!form.inline }), field('next', t('next'), 'checkbox'), same && field('clearKey', t('clear'), 'checkbox')),
        form.inline && form.autoInline && h('small', null, t('autoHint')),
        h('div', { className:'pp-line' },
          workspace.id && stats?.workspaceCount > 0 && h('button', { type:'button', onClick:() => clearMemory(false) }, t('forgetWorkspace')),
          (stats?.workspaceCount > 0 || stats?.typicalChars > 0) && h('button', { type:'button', onClick:() => clearMemory(true) }, t('forgetAll'))),
        h('small', null, t('privacy')),
        stats && !stats.error && h('small', null, stats.scope === 'workspace'
          ? t('workspaceStats').replace('{name}', workspace.name)
          : workspace.id ? t('sharedFallback').replace('{name}', workspace.name) : t('globalStats')),
        h('small', { role:'status' }, stats?.error || (stats?.typicalChars
          ? [t('words') + (stats.words.join(' · ') || '—'), t('tone') + (stats.tone.join(' · ') || '—'), t('length') + stats.typicalChars].join('　')
          : t('learning'))),
        voice && h('small', null, t('voiceStats').replace('{chars}', voice.averageChars)
          .replace('{question}', percent(voice.questionRate)).replace('{end}', percent(voice.endPunctRate))
          .replace('{polite}', percent(voice.politeRate)).replace('{emoji}', percent(voice.emojiRate)).replace('{mixed}', percent(voice.mixedRate))),
        voice?.exemplars?.length > 0 && h('small', null, t('voiceExamples') + voice.exemplars.map(text => '“' + text + '”').join(' ｜ ')),
        h('small', null, t(form.route ? 'modelNotice' : 'notice')),
        error && h('div', { role:'alert' }, error),
        h('div', { className:'pp-line' }, h('button', { className:'pp-save', type:'submit', disabled:form.enabled && (Boolean(missing) || (!form.inline && !form.next)) }, saving ? t('saving') : t('save')),
          h('button', { type:'button', onClick:close }, t('cancel')), form.enabled && !form.inline && !form.next && t('choose'))))
    }
    function Pilot({ input, inputActions: actions, useProjection, useSession, useWorkspaces, sessionId, call, t }) {
      const pair = useProjection('promptPilotPair')
      const running = useSession(s => s.running) ?? false
      const currentWorkspace = useWorkspaces(snapshot => snapshot.items.find(item => item.sessionIds.includes(sessionId)))
      const workspaceId = currentWorkspace?.workspaceId ?? ''
      const workspaceName = currentWorkspace?.title
        || currentWorkspace?.path?.split(/[\\/]/).filter(Boolean).pop() || ''
      const workspace = { id:workspaceId, name:workspaceName }
      const [config, update] = useState(null)
      const [stats, setStats] = useState(null)
      const [open, toggle] = useState(false)
      const [reload, refresh] = useState(0)
      const [attempt, retry] = useState(0)
      const [problem, fail] = useState('')
      const [result, show] = useState(null)
      const [ime, composing] = useState(false)
      const root = useRef(null), ignored = useRef(-1), seen = useRef(null), forceInline = useRef(false)
      const { draft, draftRev, phase } = input
      const plain = phase === 'plain' && !input.occurrences.length && !input.attachmentIds.length && !input.queue?.length
      const done = pair?.done ?? -1
      useEffect(() => {
        if (!config || (!open && !config.enabled)) return
        const abort = new AbortController()
        const rounds = config.enabled ? pair?.rounds ?? [] : []
        call('memory', { rounds, workspaceId, workspaceName }, abort.signal).then(value => {
          if (!abort.signal.aborted) setStats(value)
        }, e => { if (!abort.signal.aborted) setStats({error:e.message}) })
        return () => abort.abort()
      }, [config, done, open, workspaceId])
      useEffect(() => {
        const abort = new AbortController()
        visible.add(root)
        const sync = e => { update(e.detail); fail(''); ignored.current = -1; seen.current = null }
        channel.addEventListener('change', sync)
        call('settings', {}, abort.signal).then(c => { if (!abort.signal.aborted) update(c) }, e => { if (!abort.signal.aborted) fail(e.message) })
        const start = e => { if (e.target.isContentEditable) composing(true) }
        const end = () => composing(false)
        document.addEventListener('compositionstart', start, true)
        document.addEventListener('compositionend', end, true)
        return () => {
          visible.delete(root); abort.abort(); channel.removeEventListener('change', sync)
          document.removeEventListener('compositionstart', start, true)
          document.removeEventListener('compositionend', end, true)
        }
      }, [reload])
      useEffect(() => {
        const forced = forceInline.current
        forceInline.current = false
        show(null)
        if (draft) seen.current = null
        if (open) { seen.current = null; return }
        if (running) seen.current = null
        if (!config?.enabled || !plain || ime || running) return
        const mode = draft ? 'inline' : 'next'
        if (draft) {
          if (!config.inline) return
          if (!forced && !config.autoInline) return
          if (!forced && ignored.current === draftRev) return
          if (/^\s*[/@]/.test(draft) || /(^|\s)@\S*$/.test(draft)) return
        } else if (!config.next || ignored.current === draftRev) return
        const emptyKey = `${workspaceId}|${config.baseUrl}|${config.route}|${done >= 0 ? `turn:${done}` : 'opening'}`
        if (!draft && seen.current === emptyKey) return
        const abort = new AbortController()
        const timer = setTimeout(async () => {
          if (document.hidden || !root.current?.getClientRects().length) return
          const span = actions.captureInsertion()
          if (span.start !== draft.length || span.end !== draft.length || span.draftRev !== draftRev) return
          const current = { span, mode, done, draftRev }
          show({ ...current, busy:true })
          try {
            const rounds = pair?.rounds ?? []
            const { text } = await call('predict', { mode, draft:draft.slice(-1500), rounds, workspaceId, workspaceName, baseUrl:config.baseUrl, route:config.route, language:navigator.language }, abort.signal)
            if (!abort.signal.aborted) {
              if (!draft) seen.current = emptyKey
              show(text ? { ...current, text } : null)
            }
          } catch (e) { if (!abort.signal.aborted) show({ ...current, error:e.message }) }
        }, forced ? 0 : draft ? config.delay : 120)
        return () => { clearTimeout(timer); abort.abort() }
      }, [config, open, plain, ime, running, draftRev, draft, done, actions, attempt, workspaceId, workspaceName])
      const live = result?.draftRev === draftRev && result.done === done && !open && !ime && !running && plain ? result : null
      useEffect(() => {
        if (!live?.text) return
        return mountGhost(root, draft, live.text)
      }, [live?.text, draft])
      const mention = /^\s*[/@]/.test(draft) || /(^|\s)@\S*$/.test(draft)
      const canManual = Boolean(config?.enabled && config.inline && draft.trim() && plain && !ime && !running && !open && !mention)
      function requestInline() {
        if (!canManual) return
        forceInline.current = true
        seen.current = null
        ignored.current = -1
        retry(attempt+1)
      }
      function accept() {
        const now = actions.captureInsertion()
        if (now.start !== draft.length || now.end !== draft.length || now.draftRev !== draftRev) { show(null); return false }
        if (!actions.insertText(live.text, live.span)) return false
        ignored.current = draftRev + 1; show(null); return true
      }
      function dismiss() { ignored.current = draftRev; show(null) }
      useEffect(() => {
        if (!live?.text) return
        function key(e) {
          if (e.defaultPrevented || e.isComposing || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !['Tab','Escape'].includes(e.key)) return
          if (e.target !== document.activeElement || e.target !== singleEditor(root) || e.target.getAttribute('aria-expanded') === 'true') return
          if (e.target.innerText.trim() !== draft.trim()) return
          if (e.key === 'Escape') dismiss()
          else if (!accept()) return
          e.preventDefault(); e.stopPropagation()
        }
        document.addEventListener('keydown', key, true)
        return () => document.removeEventListener('keydown', key, true)
      }, [live])
      return h('div', { className:'pp-root', ref:root }, h('style', null, styles),
        h('div', { className:'pp-line' },
          h('button', { type:'button', className:'pp-toggle', title:config?.route ? JSON.parse(config.route).join(' / ') : config?.model, 'aria-expanded':open, onClick:() => {
            if (config) { ignored.current = -1; seen.current = null; toggle(!open) } else { fail(''); refresh(reload+1) }
          } }, '✦ ', t(config ? config.enabled ? 'on' : 'off' : problem ? 'retry' : 'loading')),
          problem && h('span', { role:'alert' }, problem),
          live?.busy && h('span', { role:'status' }, t('thinking')),
          live?.error && h('span', { role:'alert' }, live.error),
          live?.error && h('button', { type:'button', onClick:() => { forceInline.current = live.mode === 'inline'; seen.current = null; ignored.current = -1; retry(attempt+1) } }, t('retry')),
          live?.text && h('button', { type:'button', className:'pp-accept', title:t('accept'), 'aria-label':`${t('accept')}: ${live.text}`, onMouseDown:e => e.preventDefault(), onClick:accept }, t(live.mode === 'inline' ? 'hintInline' : 'hintNext'), ' · ', h('kbd', null, 'Tab')),
          !live && canManual && h('button', { type:'button', className:'pp-manual', title:t('manualTitle'), onMouseDown:e => e.preventDefault(), onClick:requestInline }, t('manual')),
          (live?.text || live?.error) && h('button', { type:'button', title:t('dismiss'), 'aria-label':t('dismiss'), onClick:dismiss }, '×')),
        open && h(Settings, { config, call, t, stats, setStats, workspace, close:() => toggle(false) }))
    }
    return {
      inject:['slots','locale','connection'],
      apply(ctx) {
        const ns = 'promptPilot'
        ctx.effect(() => ctx.locale.register(ns, {
          zh:{ privacy:'个性化预测默认开启，无需额外确认。启用预测后，从打开的会话学习你已发送的用词，分别保存全局共享统计与当前工作区专属统计。为模仿语气，每个工作区最多保留 3 条清洗后的代表性短示例，并随预测发送给所选模型；不保存助手回答或完整聊天。预测时优先使用当前工作区习惯，再用全局共享习惯补充，同时提供长期表达画像、工作区名称、少量风格示例和当前会话最近 3 轮节选（每轮提问最多 140 字、回答最多 220 字）。关闭预测会停止学习；可单独清除当前工作区或全部记忆。', words:'常用词：', tone:'语气和表达：', length:'平均字数（截取后）：', learning:'暂无统计。启用预测后会自动学习，重复出现的表达会显示在这里。', workspaceStats:'当前工作区「{name}」已有专属统计，将优先使用其用词与表达，全局共享习惯作补充。', sharedFallback:'当前工作区「{name}」暂无专属统计，暂时使用全局共享习惯；之后会自动学习这个工作区的用词。', globalStats:'当前会话尚未关联工作区，暂用全局共享习惯。', voiceStats:'长期表达画像：平均 {chars} 字 · 问句 {question}% · 句末标点 {end}% · 语气表达 {polite}% · emoji {emoji}% · 中英混排 {mixed}%', voiceExamples:'风格示例（本机保存，仅作语气参考）：', forgetWorkspace:'清除当前工作区', forgetAll:'清除全部记忆', confirmForgetWorkspace:'清除当前工作区的预测统计、长期画像中的对应数据和风格示例，并忽略此前该工作区的对话节选？不会影响其他工作区的专属统计，也不会删除原聊天记录。', confirmForgetAll:'清除所有工作区、长期表达画像、风格示例及全局共享统计，并忽略此前的对话节选？不会删除原聊天记录。', source:'预测模型 · DSH 模型列表', custom:'自定义 API', refresh:'刷新列表', fetching:'加载模型中…', missing:'不可用', loadError:'无法读取 DSH 模型，请重试', partial:'以下提供方加载失败：', empty:'暂无可选模型，请先在 DSH 中配置模型或使用自定义 API。', reuse:'选择 DSH 模型可直接使用对应插件的登录或密钥，不会更改聊天模型。', modelNotice:'所有会话共用此设置。空输入预测、手动或自动续写、追问会将草稿、当前工作区名称、习惯统计、长期表达画像、少量风格示例及最近 3 轮节选发送给所选模型，可能消耗额度或产生费用。输入时默认不自动预测；Tab 填入，Esc 忽略，不自动发送。', on:'预测设置 · 已开', off:'预测设置 · 已关', retry:'重新加载', loading:'预测设置…', thinking:'预测中…', hintInline:'续写', hintNext:'建议', manual:'续写', manualTitle:'续写当前草稿，不会发送', accept:'填入草稿，不会发送', dismiss:'忽略 (Esc)', url:'API 地址（兼容 Chat Completions）', model:'模型名称', keep:'已保存，留空保留', key:'本机服务可留空', delay:'自动续写停顿（200–3000 毫秒）', enable:'启用预测', inline:'允许手动续写', autoInline:'输入时自动续写', autoHint:'仅在较长停顿后自动请求，建议设为 1200–1500 毫秒；会增加模型调用和额度消耗。', next:'空输入与追问建议', clear:'删除密钥', notice:'设置对当前配置的所有会话生效。空输入建议、手动或自动续写会将未提交的草稿、当前工作区名称、习惯统计、长期表达画像、少量风格示例及最近 3 轮节选发送至所选模型，可能产生费用。输入时默认不自动预测；Tab 填入，Esc 忽略，不自动发送。', save:'保存', saving:'保存中…', cancel:'取消', choose:'请选择至少一种预测方式' },
          en:{ privacy:'Personalized predictions are on by default; no separate opt-in is needed. With predictions enabled, Prompt pilot learns from sent prompts in opened sessions, keeping global shared statistics and a separate profile for each workspace. To imitate tone, each workspace keeps at most three cleaned, representative short examples which are sent with predictions to the chosen model; assistant replies and full chats are never stored by this memory. Workspace-specific habits come first, shared habits fill gaps, and predictions also include the long-term voice profile, workspace name and up to three recent excerpts (140 user + 220 assistant characters each). Disabling predictions stops learning; clear one workspace or all memory from settings.', words:'Frequent words: ', tone:'Tone: ', length:'Mean excerpt length: ', learning:'No statistics yet. Learning starts automatically once predictions are enabled.', workspaceStats:'Workspace “{name}” has its own statistics. Its wording and tone come first, with shared habits filling gaps.', sharedFallback:'Workspace “{name}” has no specific statistics yet. Shared habits are used until you send messages here.', globalStats:'This session is not assigned to a workspace yet; shared habits are in use.', voiceStats:'Long-term voice: mean {chars} chars · questions {question}% · ending punctuation {end}% · polite expressions {polite}% · emoji {emoji}% · mixed language {mixed}%', voiceExamples:'Style examples (stored locally, used only as tone references): ', forgetWorkspace:'Clear this workspace', forgetAll:'Clear all memory', confirmForgetWorkspace:'Clear this workspace’s prediction statistics, its contribution to the long-term profile and its style examples, and ignore its prior excerpts? Other workspaces’ own profiles remain; original chats remain intact.', confirmForgetAll:'Clear every workspace, the long-term voice profile, style examples and shared statistics, and ignore prior excerpts? Original chats remain intact.', source:'Prediction model · DSH catalog', custom:'Custom API', refresh:'Refresh models', fetching:'Loading models…', missing:'Unavailable', loadError:'Cannot load DSH models. Try again.', partial:'Could not load: ', empty:'No models available. Configure a DSH model or use a custom API.', reuse:'DSH models reuse the provider’s credentials without changing the chat model.', modelNotice:'Applies to all sessions. Empty-input predictions, manual or automatic continuations and follow-ups send the draft, workspace name, habit statistics, long-term voice profile, a few style examples and up to three recent excerpts to the selected model. Quotas and charges may apply. Nothing is requested automatically while typing unless you opt in. Tab inserts, Esc dismisses. Never auto-sends.', on:'Predictions on', off:'Set up predictions · Off', retry:'Retry', loading:'Loading…', thinking:'Predicting…', hintInline:'Completion', hintNext:'Suggestion', manual:'Continue', manualTitle:'Continue this draft without sending', accept:'Insert without sending', dismiss:'Dismiss (Esc)', url:'API base URL (Chat Completions)', model:'Model ID', keep:'Saved · leave blank to keep', key:'Optional for local servers', delay:'Auto-continue delay (200–3000 ms)', enable:'Enable predictions', inline:'Allow manual continuation', autoInline:'Auto-continue while typing', autoHint:'Requests only after a longer pause. 1200–1500 ms is recommended; automatic suggestions make more model calls and may cost more.', next:'Empty-input and follow-up suggestions', clear:'Remove key', notice:'Applies to all sessions in this profile. Empty-input suggestions and manual or automatic continuations send unsent draft text, the workspace name, habit statistics, the long-term voice profile, a few style examples and up to three recent excerpts to the selected model. Charges may apply. Nothing is requested automatically while typing unless you opt in. Tab inserts, Esc dismisses. Never auto-sends.', save:'Save', saving:'Saving…', cancel:'Cancel', choose:'Choose at least one mode' }
        }))
        const t = ctx.locale.bind(ns)
        async function call(method, payload, signal = new AbortController().signal) {
          const result = await ctx.connection.rpc.call('/prompt-pilot', method, payload, signal)
          if (!result.ok) throw new Error(result.error.message)
          return result.value
        }
        const slot = 'conversation.input.dock'
        ctx.slots.inject(slot, () => ctx.slots.register({ name:slot, id:'prompt-pilot', order:10, locale:ns }, props =>
          props.input && props.inputActions ? h(Pilot, { ...props, key:props.sessionId, t, call }) : null))
      }
    }
  }
})

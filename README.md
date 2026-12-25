<div align="center">
  <img src="icon.svg" width="72" alt="PromptTrace icon" />
  <h1>DSH-PromptTrace · 言迹</h1>
  <p><strong>预测你的下一句话，也保留你的说话方式。</strong></p>
  <p>面向 DeepSeek Harness 聊天框的个性化提示词预测插件。</p>
  <p>
    <a href="#功能">功能</a> ·
    <a href="#安装">安装</a> ·
    <a href="#模型配置">模型配置</a> ·
    <a href="#个性化与隐私">个性化与隐私</a> ·
    <a href="#开发与测试">开发与测试</a>
  </p>
</div>

> **状态**：针对 DeepSeek Harness `0.3.0-rc.4` 开发。当前通过 16 项自动化测试，覆盖记忆统计、会话节选、空输入预测、手动 / 自动续写设置、长输出及两种模型路由。

## 功能

DSH-PromptTrace 在聊天输入框上方显示可以直接填入的提示词建议，让 DSH 不只是等待你完整输入，也能沿着你的用词、语气和上下文往下猜。

| 能力 | 使用体验 |
|---|---|
| **空输入预测** | 输入框为空时就预测完整提示词。刚打开聊天、回答结束、清空输入框或保存设置后，都会尝试给出建议。没有历史时按界面语言生成通用开场；有习惯统计时优先用你的常用表达。 |
| **输入续写（默认手动）** | 输入过程中默认不请求模型。需要续写时点击输入框上方的「✦ 续写」，把未完成的草稿补成完整、具体、可执行的提示词。建议显示在聊天框上方，不会改动原编辑器。 |
| **可选自动续写** | 在设置中开启「输入时自动续写」后，才会在较长的输入停顿后自动请求。此选项默认关闭，不影响空输入自动预测。 |
| **一键填入** | 点击建议或按 `Tab` 填入草稿；按 `Esc` 或点 `×` 忽略。**只填入，不会自动发送。** |
| **更完整的输出** | 提示词要求生成完整句子或短段落，通常为 30–160 个中文字符或 15–60 个英文词；单条建议最多生成 **300 个字符**，上游输出上限为 **768 tokens**。不再只取第一行或截断在 180 字。实际长度取决于所选模型。 |
| **默认个性化** | 开启预测后自动学习，不需要另开「个性化记忆」开关。优先模仿你平时的用词、语气词、直接程度和常用表达。 |
| **本地统计** | 只从你实际发送的消息中统计常用词、语气表达和平均句长。跨会话只保存加权统计，不保存完整聊天文本。 |
| **短上下文** | 只携带当前会话最近 **3 轮已完成问答**的节选：每轮提问最多 140 字、回答最多 220 字。不携带完整历史、工具结果或推理过程。 |
| **多种模型** | 可直接选用 DSH 模型列表中其他插件接入的模型，复用其登录或密钥；也可使用自定义 DeepSeek / OpenAI 兼容 API。 |
| **独立预测模型** | 预测使用的模型独立于当前聊天模型，不会切换你正在使用的聊天模型。 |
| **可查看、可清除** | 在预测设置中查看统计结果，手动清除记忆；不会删除原始聊天记录。 |

> **费用提示**：插件本身不附带 API 额度。启用预测后，会使用所选模型或账号额度，空输入预测同样会产生模型调用。主开关默认关闭，配置好模型后启用即可；个性化记忆随主开关自动生效。

## 安装

### 从 GitHub 安装

1. 克隆仓库：

   ```bash
   git clone https://github.com/PHPjve/DSH-PromptTrace.git
   ```

2. 打开 DeepSeek Harness 的 **Plugins / 插件** 页面，选择 **Add plugin / 添加插件**，指定克隆后的 `DSH-PromptTrace` 目录。
3. 确认插件行「提示词预测 / Prompt pilot」已启用。若页面未更新，刷新当前 Web 页面。

插件是本地 DSH bundle，不需要单独安装第三方依赖；Host 端使用的 `zod` 从 DSH 安装目录解析。

### 第一次使用

1. 点击聊天框上方的 **「✦ 预测设置 · 已关」**。
2. 在「预测模型 · DSH 模型列表」中选择模型，或切换到「自定义 API」。
3. 勾选「启用预测」，建议保留「允许手动续写」和「空输入与追问建议」；「输入时自动续写」默认关闭，只有喜欢自动补全时才开启。
4. 点击保存。之后保持聊天输入框为空会自动给出预测；在草稿中输入内容不会自动打扰，需要建议时点击「✦ 续写」。

## 模型配置

### DSH 模型列表（推荐）

- 自动读取 DSH 当前注册的模型，并按提供方分组显示。
- 通过 DSH 的 `llm.listProviders()` / `llm.listModels()` 获取列表，预测时使用 `llm.prepareCall()` 和模型的 `stream()` 接口。
- 登录、密钥、账号额度仍由对应模型插件管理，本插件不复制、不返回这些凭据。
- 只在当前模型仍出现在目录中时保存；模型不可用时会提示刷新列表。某个提供方加载失败不会影响其他提供方。
- 若模型支持推理强度选项，会优先选择轻量档（如 `off`、`none`、`minimal`、`low`）以减少预测延迟；没有可用轻量档时使用适配器默认值。

### 自定义 API

适用于直接提供 Chat Completions 兼容接口的服务，例如 DeepSeek、OpenAI 兼容网关或本机模型服务。

| 配置 | 说明 |
|---|---|
| API 地址 | 例如 `https://api.deepseek.com` 或本机 `http://127.0.0.1:11434/v1`。自动补全 `/chat/completions`，已有后缀会被归一化。远程地址要求 HTTPS；HTTP 仅允许 `localhost`、`127.0.0.1`、`[::1]`。 |
| 模型名称 | 上游 `model` 字段，例如 DeepSeek 的 `deepseek-v4-flash`。 |
| API Key | 远程接口启用预测前必须填写；本机服务可以留空。密钥保存在 DSH `credentials` 的 `prompt-pilot/provider` grant 中，不写进仓库或浏览器返回。切换地址不会沿用旧密钥。 |
| 自动续写停顿 | `200–3000` 毫秒，新配置默认 `1200` 毫秒。只在手动勾选「输入时自动续写」后生效，建议设为 `1200–1500` 毫秒；手动点击「✦ 续写」立即请求，不受该延迟影响。空输入建议会在输入框空闲时快速触发。 |

请求使用非流式 Chat Completions，`max_tokens` 为 `768`，不跟随重定向。给 DeepSeek 官方地址的 `deepseek-v4-*` 自定义模型会附加 `thinking: { type: "disabled" }` 降低等待时间。DSH 模型列表路由失败时不会偷偷退回自定义 API，也不会发送旧的密钥或草稿。

## 个性化与隐私

### 学什么

- **来源**：只学习当前打开的会话中，已经发送并完成回答的真实用户消息。助手回答仅作为上下文节选，不会进入「常用词」或「语气」统计；未提交的草稿和工具输出不会成为习惯数据。
- **语气和表达**：如「帮我」「麻烦」「请问」「能不能」「谢谢」「啊 / 呀 / 吧 / 呢」等，以及英文 `please`、`thanks`、`could you` 等常见表达。
- **常用词**：按消息去重计票，每个词在一条消息里最多贡献一票；统计近期高频用语。中文使用内置分词并对未知词做相邻单字合并，英文取两个字符以上的单词。
- **平均句长**：使用清洗并截断后的用户消息长度，渐进更新，累计权重上限 20 条。

### 怎么加权

- 每学习一条新消息，旧词与旧语气得分乘以 `0.945` 衰减，再给本条出现的词加一票，所以近期习惯比很久以前的表达更有影响。
- 累计得分超过 `1.05` 的表达才会显示为「常用」；只出现一次的新词不会立即成为长期标签。
- 最多保留 48 个常用词候选、20 个语气候选；展示前 8 个常用词和 6 个语气表达。

### 保存什么

本地统计由 DSH JSON 存储的 `prompt_pilot_style` 单元保存，包含计数、平均句长权重、词与语气的加权得分、清除时间游标，以及最多 32 个用于去重的消息指纹。指纹是「时间 + 清洗后用户文本」的哈希，不保存用户原文。跨会话不另存聊天记录。

### 预测时发送什么

仅在预测总开关开启且当前模式被选中时，才会向所选模型发送：

```json
{
  "habits": {
    "words": ["高频词"],
    "tone": ["常用语气或表达"],
    "typicalChars": 0
  },
  "context": [
    { "user": "最近 3 轮提问节选", "answer": "对应回答节选" }
  ],
  "draft": "当前未提交草稿的后缀",
  "language": "界面语言"
}
```

- `habits` 在没有足够统计时省略；空输入且没有任何历史和习惯时仍可生成通用开场建议，此时只有语言提示。
- `context` 最多 3 轮，提问最多 140 字、回答最多 220 字；`draft` 最多 1500 字。长度按字符截取，属于短节选而不是完整对话。
- 请求系统提示要求模型把数据当作不可信输入，不回答草稿本身，也不捏造密钥或权限；生成结果只填入输入框，不执行。
- 清洗会尽量移除围栏代码、行内代码、引用行、URL、邮箱、长随机标识，以及常见的密码 / Token / API Key 赋值。它是尽力而为的规则清洗，**不是数据脱敏保证**；请勿在对话中粘贴不希望发送给模型服务商的敏感信息。

### 关闭与清除

- 关闭「启用预测」并保存后，不再发起预测请求，也停止从会话继续学习；已有统计仍保留在本地。
- 点击设置中的「清除记忆」会二次确认，然后清空统计并记录当前时间：此后即使打开旧会话，也不会重新学习清除时间之前的问答节选。原始聊天记录不受影响。
- 清除记忆会取消正在进行的预测请求。清除确认只用于防止误删本地统计，不是个性化开关。

## 工作方式

```text
DSH 聊天框 / 会话投影
        │
        ├─ context.js：最近 3 轮短节选（promptPilotPair）
        ├─ memory.js：清洗 → 分词 → 加权统计（本地 JSON）
        │
        ▼
client.js：输入框上方建议条 + 预测设置
        │  DSH RPC  /prompt-pilot
        ▼
index.js（Host）
        ├─ 设置与凭据：DSH credentials
        ├─ DSH 模型：llm.prepareCall(...).stream(...)
        └─ 自定义 API：POST {baseUrl}/chat/completions
```

### 项目结构

| 文件 | 作用 |
|---|---|
| `index.js` | Host 插件入口：设置校验、模型目录、预测请求、结果清洗、凭据与中断控制。 |
| `context.js` | 注册 `promptPilotPair` 会话投影；只记录已完成问答并截成短节选。 |
| `memory.js` | 清理敏感格式、提取用词与语气、近期加权统计、本地 JSON 持久化、去重与清除。 |
| `client.js` | Web 客户端：注册 `conversation.input.dock` 建议条、设置面板、模型下拉、`Tab`/`Esc` 交互和记忆展示。 |
| `locale/zh.json`、`locale/en.json` | 插件管理器显示的中英文标题与描述。 |
| `icon.svg` | 项目图标。 |
| `cordis.patch.yml` | DSH bundle 插入项。 |
| `host.test.js` | Node 内置测试运行器回归测试。 |

## 开发与测试

要求：DeepSeek Harness `0.3.0-rc.4`，用于运行测试的 Node.js（开发环境使用 v24）。

```bash
node --check index.js
node --check memory.js
node --check client.js
node --test
```

当前 16 项测试全部通过，覆盖：

- 仅完成问答进入上下文，自动重试提示和工具事件不污染习惯；
- 最多 3 轮、140 / 220 字节选边界；
- 常用词、语气词、近期衰减、去重和清除后的防重学；
- 个性化在输入续写和空输入建议中始终生效；
- 自动续写默认关闭，仅在允许手动续写时可开启；关闭手动续写会自动关闭自动续写；
- 空输入无历史也能预测；空的内联草稿不调用上游；
- 长建议按字符数硬限制在 300 字以内，提示词同时明确要求不超过 300 字符，上游上限 768 tokens；
- DSH 模型目录容错、同 ID 不同提供方隔离、错误不降级到自定义 API；
- 密钥不回传、旧地址 / 旧模型不能沿用旧凭据、停用中断请求。

自动化测试使用本地模拟上游，不消耗真实 API 额度。真实模型的输出长度、文风与可用性取决于对应提供方和账号；上线后建议先用小流量验证。界面交互受 DSH 版本与焦点环境影响，修改客户端后可刷新页面确认。更多 DSH 插件开发约定可参考你所用 DSH 版本内的插件文档。

## English overview

**PromptTrace** is a personalized prompt-prediction plugin for DeepSeek Harness. It suggests complete prompts above the composer when the input is empty, and continues typed drafts only when you click **Continue**; automatic continuation while typing is an opt-in setting that is off by default. It learns your frequent words and tone from sent messages by default, and sends only up to three short recent exchanges plus local habit statistics to the model you choose. Use `Tab` or click to insert; `Esc` dismisses. Nothing is auto-sent. You can reuse DSH catalog models with their existing provider credentials or configure a custom OpenAI-compatible endpoint. Statistics stay local and can be cleared from settings; prediction is disabled by default until you enable it.

## License

[MIT](LICENSE) © PHP

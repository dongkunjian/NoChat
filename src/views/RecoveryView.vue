<script setup lang="ts">
// 找回入口：零操作自动恢复状态机（core/recovery.ts 14 态）。
// 扫码交接失败 30 秒 → 状态机自动降级到 12 词身份码 → 1031 请求 → 1032 自动回传并集合并。
// 页面只做三件事：显示当前状态、提供身份码输入（降级路径）、显示合并进度。
// 命名铁律：一律叫「身份码」，不叫「恢复码」。
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { restoreFromPhrase } from '../core/identity'
import {
  startRecoveryFlow, submitPhrase, handleRecoverRes, cancelRecovery,
  type RecoverState, type RecoveryHooks
} from '../core/recovery'
import { DIST_EVENT_KIND } from '../core/distributed-constants'
import { relay } from '../core/relay'

const store = useAppStore()
const router = useRouter()

const phrase = ref('')
const busy = ref(false)
const error = ref('')
const errorActions = ref<string[]>([])
const toast = ref('')

// 状态机投影：UI 只读这几个响应式值，不自己判断走哪条路
const sessionId = ref('')
const recoverState = ref<RecoverState>('idle')
const percent = ref(0)
const merged = ref({ contacts: 0, groups: 0, posts: 0, messages: 0 })
/** 扫码等待态是否已被跳过：状态机自动降级（30s）或用户主动点「直接输入身份码」 */
const phraseMode = ref(false)

const STATE_HINT: Record<RecoverState, string> = {
  idle: '正在准备找回…',
  awaiting_handoff: '正在等旧设备扫码交接；30 秒没有回应，会自动切换到输入 12 词身份码。',
  phrase_entered: '请输入当初那 12 个词，用空格隔开。后面会自动接着找你的人和群。',
  phrase_error: '身份码不对，请核对这 12 个词。',
  derived: '身份码已认出，正在连接转话站。',
  announcing: '正在把找回请求广播出去。',
  collecting: '请求已发出，正在等持有你资料的设备回应。',
  merging: '收到回应，正在合并通讯录和群。',
  partial_ready: '通讯录已经接上，后台还在继续找。',
  partial: '接上了部分资料，后台还在继续找。',
  complete: '找回完成。',
  degraded_empty: '身份码可用，但通讯录暂时是空的，后台还在继续找。',
  failed_offline: '现在连不上转话站，暂时找不回来。',
  failed_no_data: '网络里还没有设备存着你的资料，再等等，或让一位好友打开一次 NoChat。'
}

const hooks: RecoveryHooks = {
  onState: (s, session) => {
    recoverState.value = s
    sessionId.value = session.id
    if (s !== 'idle' && s !== 'awaiting_handoff') phraseMode.value = true
  },
  onProgress: (p) => {
    percent.value = p.percent
    merged.value = { contacts: p.contacts, groups: p.groups, posts: p.posts, messages: p.messages }
  },
  onError: (e) => {
    error.value = e.message
    errorActions.value = e.actions || []
    if (e.code === 'HANDOFF_TIMEOUT') phraseMode.value = true
  }
}

const statusHint = computed(() => {
  // 用户提前选了输入路径时，状态机还在等扫码，但文案不该再让人去等
  if (phraseMode.value && (recoverState.value === 'idle' || recoverState.value === 'awaiting_handoff')) {
    return STATE_HINT.phrase_entered
  }
  return STATE_HINT[recoverState.value]
})
const showScanning = computed(() => !phraseMode.value &&
  (recoverState.value === 'idle' || recoverState.value === 'awaiting_handoff'))
const showProgress = computed(() => percent.value > 0)
const canEnter = computed(() => [
  'derived', 'announcing', 'collecting', 'merging',
  'partial_ready', 'partial', 'complete', 'degraded_empty'
].includes(recoverState.value))

/** 已输入的词：空格/换行都算分隔，最多取 12 个给序号格用 */
const words = computed(() => phrase.value.trim().split(/\s+/).filter(Boolean).slice(0, 12))
const SLOTS = Array.from({ length: 12 }, (_, i) => i + 1)

function flash(msg: string) { toast.value = msg; setTimeout(() => (toast.value = ''), 3000) }

async function paste() {
  try {
    const text = await navigator.clipboard.readText()
    if (!text.trim()) { flash('剪贴板里没有内容'); return }
    phrase.value = text.trim()
    error.value = ''; errorActions.value = []
  } catch {
    flash('浏览器不让读剪贴板，请长按输入框手动粘贴')
  }
}

let offRecoverRes: (() => void) | null = null

onMounted(() => {
  // 入口自动选择：无身份 → 等扫码 30s → 状态机自己降级，页面不替用户判断
  void startRecoveryFlow({ hooks })
  // 1032 自动回传：交给状态机验签/解密/并集合并，进度通过 hooks 推到界面
  offRecoverRes = relay.onEvent(ev => {
    if (ev.kind !== DIST_EVENT_KIND.RECOVER_RES) return
    void handleRecoverRes(ev, hooks)
  })
})

onUnmounted(() => {
  offRecoverRes?.()
  if (sessionId.value) cancelRecovery(sessionId.value) // 只清定时器，绝不清数据
})

async function restore() {
  const list = phrase.value.trim().split(/\s+/).filter(Boolean)
  if (list.length !== 12) {
    error.value = '要 12 个词，用空格隔开。少一个都不行。'
    errorActions.value = []
    return
  }
  busy.value = true
  error.value = ''
  errorActions.value = []
  try {
    // 身份码先落本机：1032 解密与 store 都要本机身份
    await restoreFromPhrase(phrase.value.trim())
    await store.init()
    store.configureRelay()
    await new Promise(r => setTimeout(r, 0)) // 等 relay 配置落地再 connect，避免首条 1031 丢在空连接池
    store.startListening()
    // 本会话已用身份码验证过本人，绕过刷脸门禁，避免刚恢复又被挡
    sessionStorage.setItem('nochat_face_bypass', '1')

    // 在已有会话上提交身份码：phrase_entered → derived → announcing → collecting
    const sid = sessionId.value
    const session = sid
      ? await submitPhrase(sid, phrase.value.trim(), hooks)
      : await startRecoveryFlow({ phrase: phrase.value.trim(), hooks })
    sessionId.value = session.id

    // 旧版自备份兜底：并行取回，不阻塞状态机进度展示
    void store.restoreBackup().then(backup => {
      if (backup) flash(`旧备份也接上了 ${backup.contacts} 位好友${backup.groups ? `、${backup.groups} 个群` : ''}`)
    }).catch(() => {})
  } catch (e) {
    // 错词也让状态机记成 phrase_error（不会广播），保证界面状态与内部一致
    if (sessionId.value && ['idle', 'awaiting_handoff', 'phrase_entered', 'phrase_error',
      'failed_offline', 'failed_no_data'].includes(recoverState.value)) {
      void submitPhrase(sessionId.value, phrase.value.trim(), hooks).catch(() => {})
    }
    error.value = e instanceof Error ? e.message : '没认出来，请核对这 12 个词'
    errorActions.value = []
  } finally { busy.value = false }
}
</script>

<template>
  <section class="nc-page nc-page--list">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">找回身份</span>
    </header>

    <div class="nc-page__body nc-page__scroll nc-subpage">
      <h2 class="nc-subpage__h2">找回身份</h2>

      <!-- 当前状态：14 态状态机投影，30s 无扫码应答自动降级到 12 词身份码 -->
      <div class="nc-recover-status" role="status" aria-live="polite">
        <span class="nc-recover-status__dot" :class="{ 'nc-recover-status__dot--busy': !canEnter }"></span>
        <span>{{ statusHint }}</span>
      </div>

      <!-- 进度：1032 回传后的并集合并结果 -->
      <div v-if="showProgress" class="nc-recover-progress">
        <div class="nc-recover-progress__bar">
          <span class="nc-recover-progress__fill" :style="{ width: percent + '%' }"></span>
        </div>
        <div class="nc-recover-progress__meta">
          找回进度 {{ percent }}% · 通讯录 {{ merged.contacts }} · 群 {{ merged.groups }} · 动态 {{ merged.posts }} · 消息 {{ merged.messages }}
        </div>
      </div>

      <!-- 扫码交接等待态：可手动提前输入身份码，不点也会在 30s 后自动降级 -->
      <div v-if="showScanning" class="nc-recover-scan">
        <div class="nc-recover-scan__spinner" aria-hidden="true"></div>
        <p>等待旧设备扫码交接。没等到也没关系，30 秒后会自动切到输入身份码。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block" @click="phraseMode = true">直接输入身份码</button>
      </div>

      <template v-else-if="!canEnter">
        <div class="nc-subpage__lead">没有人记得住 12 个词。当初存到备忘录里的身份码，直接贴进来就行。</div>

        <button class="nc-paste-btn" @click="paste">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="3" width="8" height="4" rx="1.5"/><path d="M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2"/></svg>
          粘贴身份码
        </button>

        <textarea v-model="phrase" class="nc-paste-box" rows="3"
          placeholder="在这里粘贴，或直接输入 12 个词（用空格隔开）"
          autocomplete="off" spellcheck="false"></textarea>

        <!-- 12 个序号格：填了几个就亮几个，灰序号是画布口径 -->
        <div class="nc-phrase-grid">
          <div v-for="n in SLOTS" :key="n" class="nc-phrase-grid__w" :class="{ 'nc-phrase-grid__w--on': words[n - 1] }">
            <template v-if="words[n - 1]">{{ words[n - 1] }}</template>
            <template v-else>{{ n }}</template>
          </div>
        </div>

        <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
        <ul v-if="errorActions.length" class="nc-recover-actions">
          <li v-for="a in errorActions" :key="a">{{ a }}</li>
        </ul>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-btn--lg nc-subpage__main" :disabled="busy" @click="restore">
          {{ busy ? '正在接上…' : '接入身份' }}
        </button>
      </template>

      <!-- 身份码已验证、可先进去用；1032 仍在后台继续找 -->
      <button v-if="canEnter" class="nc-btn nc-btn--block nc-recover-enter" @click="router.replace('/messages')">
        进入 NoChat
      </button>

      <!-- §6.3 逐字：身份码页底部 -->
      <div class="nc-honest nc-u-mt-5">
        <p class="nc-honest__lead">先说清楚：</p>
        <p>接上以后，<strong>通讯录会跟过来，聊天记录不会</strong>——聊过的字句只留在当时那台设备上。</p>
        <p>这 12 个词等于你的号。丢了它，这个号上的通讯录就再也找不回来，没有人能帮你——包括我们。</p>
        <p>别输入到别人的设备上，也别交给任何人。</p>
      </div>
    </div>
    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<style scoped>
.nc-recover-status {
  display: flex; align-items: flex-start; gap: 8px; margin: 12px 0 14px;
  padding: 10px 12px; border-radius: 10px; font-size: 14px; line-height: 1.5;
  color: var(--text-secondary); background: var(--surface-2, rgba(127, 127, 127, .08));
}
.nc-recover-status__dot {
  flex: 0 0 auto; width: 8px; height: 8px; margin-top: 6px;
  border-radius: 50%; background: var(--primary);
}
.nc-recover-status__dot--busy { animation: nc-recover-pulse 1.2s ease-in-out infinite; }
@keyframes nc-recover-pulse { 50% { opacity: .35; } }

.nc-recover-progress { margin-bottom: 14px; }
.nc-recover-progress__bar {
  height: 6px; border-radius: 3px; overflow: hidden;
  background: var(--divider, rgba(127, 127, 127, .2));
}
.nc-recover-progress__fill {
  display: block; height: 100%; background: var(--primary); transition: width .3s ease;
}
.nc-recover-progress__meta { margin-top: 6px; font-size: 12px; color: var(--text-secondary); }

.nc-recover-scan { padding: 18px 0 6px; text-align: center; }
.nc-recover-scan__spinner {
  width: 28px; height: 28px; margin: 0 auto 12px; border-radius: 50%;
  border: 2px solid var(--divider, rgba(127, 127, 127, .2)); border-top-color: var(--primary);
  animation: nc-recover-spin .9s linear infinite;
}
@keyframes nc-recover-spin { to { transform: rotate(360deg); } }
.nc-recover-scan p { font-size: 14px; line-height: 1.6; color: var(--text-secondary); }

.nc-recover-actions {
  margin: 8px 0 0; padding-left: 18px; font-size: 13px; line-height: 1.7;
  color: var(--text-secondary);
}
.nc-recover-enter {
  margin-top: 12px; padding: 13px; border: 1px solid var(--primary); border-radius: 12px;
  background: transparent; color: var(--primary); font-size: var(--font-md, 15px);
  font-weight: 600; cursor: pointer; font-family: inherit;
}
</style>

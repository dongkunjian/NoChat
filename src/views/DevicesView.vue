<script setup lang="ts">
// 我的设备（方案 §1.2 路径 E / U2-3）
//
// 任何一端都能进——不再有「只有主设备才能管设备」。
// 两个动作：「添加设备」→ /add-device；「移出」→ 二次确认弹层。
//
// 口径铁律（§6.3，逐字，不许软化）：
//   无中心架构下「移出」= 不再给这台设备同步，不是远程销毁。
//   真要彻底断开，只能重置身份。
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import type { DeviceInfo } from '../core/types'

const store = useAppStore()
const router = useRouter()

const toast = ref('')
const confirmTarget = ref<DeviceInfo | null>(null)
const busy = ref(false)

const devices = computed<DeviceInfo[]>(() => store.deviceList || [])
const activeCount = computed(() => devices.value.filter(d => d.status !== 'removed').length)

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3200)
}

function isMe(d: DeviceInfo) { return !!store.deviceMe && d.id === store.deviceMe }
function isRemoved(d: DeviceInfo) { return d.status === 'removed' }

function deviceTime(ts: number) {
  if (!ts) return ''
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function askRemove(d: DeviceInfo) { confirmTarget.value = d }

async function doRemove() {
  const d = confirmTarget.value
  if (!d || busy.value) return
  busy.value = true
  try {
    const ok = await store.removeDevice(d.id)
    confirmTarget.value = null
    if (!ok) { flash('没能移出，稍后再试'); return }
    const left = activeCount.value - (isRemoved(d) ? 0 : 1)
    flash(left <= 1 ? '已移出。现在只剩这台设备在用这个号。' : '已移出。')
  } catch {
    flash('没能移出，稍后再试')
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  try { await store.refresh() } catch { /* 没连上也能看本地清单 */ }
})
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">我的设备</span>
      <button class="nc-icon-btn" aria-label="添加设备" @click="router.push('/add-device')">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
      </button>
    </header>

    <div class="nc-page__body nc-page__scroll nc-u-p-4">
      <div class="nc-card">
        <div v-if="!devices.length" class="nc-empty nc-empty--guide">
          <div class="nc-empty__title">还没添加别的设备</div>
          <p class="nc-empty__desc">在另一台手机或电脑上打开 NoChat，点「添加设备」，扫一下就好。</p>
        </div>

        <div v-for="d in devices" :key="d.id" class="nc-device" :class="{ 'nc-device--off': isRemoved(d) }">
          <span class="nc-device__icon">
            <svg v-if="d.type === 'phone'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/></svg>
            <svg v-else-if="d.type === 'tablet'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="2" width="16" height="20" rx="3"/><path d="M11 18h2"/></svg>
            <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>
          </span>
          <div class="nc-device__body">
            <div class="nc-device__name">
              {{ d.name || '设备' }}
              <span v-if="isMe(d)" class="nc-device__tag">本机</span>
            </div>
            <!-- §6.3 逐字：「已移出 · 这台设备不会再同步」 -->
            <div v-if="isRemoved(d)" class="nc-device__time">已移出 · 这台设备不会再同步</div>
            <div v-else class="nc-device__time">{{ d.ts ? `最近上线 ${deviceTime(d.ts)}` : '还没上线过' }}</div>
          </div>
          <button v-if="!isRemoved(d)" class="nc-btn nc-btn--sm nc-btn--danger" @click="askRemove(d)">移出</button>
        </div>
      </div>

      <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" @click="router.push('/add-device')">
        添加设备
      </button>

      <!-- §6.3 逐字：/devices 页底部固定说明 -->
      <div class="nc-honest nc-u-mt-5">
        <p class="nc-honest__lead">这些设备都在用你的同一个号，消息和通讯录会在它们之间同步。</p>
        <p>NoChat 没有服务器，所以「移出」只是让这台设备不再同步新消息——它上面已有的旧消息还在。想彻底断开，只能重置身份，代价是通讯录里的人都要重新加一遍。</p>
      </div>
    </div>

    <!-- 移出确认弹层（§6.3 逐字） -->
    <div v-if="confirmTarget" class="nc-overlay" @click.self="confirmTarget = null">
      <div class="nc-sheet">
        <div class="nc-sheet__title">移出这台设备？</div>
        <div class="nc-honest">
          <p>移出后，这台设备不再收到新消息，也不再同步通讯录。</p>
          <p>但它上面已有的旧消息和你的身份还在，它仍然能离线查看——<strong>我们删不掉它，因为没有中心能替你删</strong>。</p>
          <p>想彻底断开？用「重置身份」。</p>
        </div>
        <button class="nc-btn nc-btn--danger-solid nc-btn--block nc-u-mt-4" :disabled="busy" @click="doRemove">
          {{ busy ? '正在移出…' : '移出' }}
        </button>
        <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" :disabled="busy" @click="confirmTarget = null">取消</button>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

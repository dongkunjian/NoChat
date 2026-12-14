<script setup lang="ts">
import NcIcon from '../components/NcIcon.vue'
// 网络与转话站（P1：只显个数，不显任何 URL）
//
// 目标（老板原话）："转话站只显个数，所有的网址必须隐藏且加密"。
// - 地址 AES-GCM 加密存 IndexedDB（core/db.ts relay-vault），UI 只读条数；
// - 进阶设置可手动添加中继，添加后同样只存密文、列表不显明文；
// - 诚实边界：加密防翻本地存储/抓静态包，防不了 F12 看运行时 WebSocket URL。
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { relay } from '../core/relay'
import type { RelayStatus } from '../core/relay'
import { getRelayCount, addRelay } from '../core/relay-vault'
import { useI18n } from '../i18n/composables/useI18n'

const router = useRouter()
const store = useAppStore()
const { t } = useI18n()

const status = ref<RelayStatus>(relay.getStatus())
const counts = ref(relay.getStatusCounts())
const relayCount = ref(0)
const toast = ref('')
const advanced = ref(false)
const newRelay = ref('')
const adding = ref(false)
let timer: ReturnType<typeof setInterval> | null = null

const statusDot = computed(() => {
  if (status.value === 'connected') return 'nc-relay-dot--ok'
  if (status.value === 'partial' || status.value === 'connecting') return 'nc-relay-dot--wait'
  return 'nc-relay-dot--off'
})
const statusText = computed(() => {
  const { online, total } = counts.value
  if (status.value === 'connected') return t('network.status.connected', { online, total })
  if (status.value === 'partial') return t('network.status.partial', { online, total })
  if (status.value === 'connecting') return t('network.status.connecting')
  return t('network.status.offline')
})

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}

async function refresh() {
  status.value = relay.getStatus()
  counts.value = relay.getStatusCounts()
  relayCount.value = await getRelayCount()
}

function retry() {
  relay.reconnect()
  store.configureRelay()
  setTimeout(refresh, 300)
  flash(t('network.retry.toast'))
}

async function doAdd() {
  if (adding.value) return
  adding.value = true
  try {
    const ok = await addRelay(newRelay.value)
    if (!ok) { flash(t('network.add.invalid')); return }
    newRelay.value = ''
    await refresh()
    store.configureRelay()
    flash(t('network.add.done'))
  } finally { adding.value = false }
}

onMounted(() => {
  void refresh()
  timer = setInterval(() => { void refresh() }, 2000)
})
onUnmounted(() => { if (timer) clearInterval(timer) })
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" :aria-label="t('aria.back')" @click="router.back()">
        <NcIcon name="arrow-left" :size="20" />
      </button>
      <span class="nc-header__title">{{ t('network.title') }}</span>
      <span class="nc-header__spacer"></span>
    </header>

    <div class="nc-page__body nc-page__scroll w-body">
      <div class="nc-cellgrp">
        <div class="nc-cell">
          <span class="nc-cell__label">{{ t('network.status.label') }}</span>
          <span class="nc-cell__value">
            <span class="nc-relay-dot" :class="statusDot"></span>{{ statusText }}
          </span>
        </div>
        <!-- P1：只显个数，不显任何地址 -->
        <div class="nc-cell">
          <span class="nc-cell__label">{{ t('network.count.label') }}</span>
          <span class="nc-cell__value">{{ t('network.count.value', { n: relayCount }) }}</span>
        </div>
      </div>

      <button class="nc-btn nc-btn--secondary nc-btn--block" @click="retry">{{ t('network.reconnect') }}</button>

      <!-- 进阶设置：手动添加中继（折叠） -->
      <button class="w-advanced-toggle" type="button" @click="advanced = !advanced">
        {{ advanced ? '−' : '+' }} {{ t('network.add.title') }}
      </button>
      <div v-if="advanced" class="w-advanced">
        <input v-model="newRelay" class="nc-input" :placeholder="t('network.add.placeholder')" @keyup.enter="doAdd" />
        <button class="nc-btn nc-btn--primary nc-btn--sm" :disabled="adding || !newRelay.trim()" @click="doAdd">
          {{ adding ? t('common.loading') : t('network.add.cta') }}
        </button>
        <p class="w-hint">{{ t('network.add.hint') }}</p>
      </div>

      <div class="nc-honest nc-u-mt-4">
        <p class="nc-honest__lead">{{ t('network.honest.lead') }}</p>
        <p>{{ t('network.honest.relay') }}</p>
        <p>{{ t('network.honest.encrypted') }}</p>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<style scoped>
.w-body { padding: 16px; }
.w-advanced-toggle { display: block; width: 100%; margin-top: 16px; padding: 8px 0; border: 0; background: transparent; color: var(--text-tertiary); font-size: 13px; text-align: left; cursor: pointer; }
.w-advanced { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px; border: 1px solid var(--row-line); border-radius: 10px; background: var(--surface-tint); }
.w-advanced .nc-input { flex: 1; min-width: 200px; }
.w-hint { width: 100%; margin: 0; font-size: 11px; line-height: 1.5; color: var(--text-tertiary); }
.nc-header { min-height: 48px; background: var(--surface); border-bottom: 1px solid var(--row-line); }
.nc-header__title { font-size: 17px; font-weight: 600; color: var(--text); }
.nc-icon-btn { min-width: 44px; min-height: 44px; color: var(--text); }
.nc-cellgrp { border-radius: 12px; overflow: hidden; }
.nc-cell { min-height: 52px; font-size: 15px; }
.nc-cell__value { color: var(--text-secondary); font-size: 13px; }
.nc-btn { min-height: 46px; border-radius: 8px; font-size: 16px; font-weight: 600; }
.nc-input, .nc-textarea { background: var(--bg-subtle); border: 1px solid var(--border); border-radius: 8px; min-height: 46px; }
</style>

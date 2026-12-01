<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'

const route = useRoute()
const router = useRouter()
const store = useAppStore()

const status = ref<'ready' | 'busy' | 'done' | 'error'>('ready')
const msg = ref('')
const deviceId = computed(() => String(route.query.d || ''))
const nonce = computed(() => String(route.query.n || ''))

onMounted(() => {
  if (!store.myPub) {
    status.value = 'error'
    msg.value = '先用你的手机配对或恢复码找回身份，再来授权。'
    return
  }
  if (!deviceId.value || !nonce.value) {
    status.value = 'error'
    msg.value = '这张授权码不完整，可能链接被截断了。'
  }
})

async function confirm() {
  if (status.value !== 'ready') return
  status.value = 'busy'
  try {
    const ok = await store.grantLogin(deviceId.value, nonce.value)
    if (!ok) throw new Error('no connection')
    status.value = 'done'
    msg.value = '已重新授权，对方会自动回到主界面。'
  } catch {
    status.value = 'error'
    msg.value = '没能授权出去，网络没连上，稍后再试。'
  }
}
</script>

<template>
  <section class="nc-page">
    <header class="nc-topbar">
      <span class="nc-header__spacer"></span>
      <span class="nc-topbar__title">重新上线</span>
      <span class="nc-header__spacer"></span>
    </header>

    <div class="nc-invite">
      <div class="nc-warning-box nc-u-mb-5">
        只给你自己的设备授权。如果这不是你的设备，直接离开这一页。
      </div>

      <template v-if="status === 'ready'">
        <div class="nc-invite__ok">?</div>
        <div class="nc-invite__name">确认让这台设备重新上线？</div>
        <p class="nc-hint">确认后，这台设备就能继续用它原来的身份和通讯录。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-5" @click="confirm">确认授权</button>
        <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="router.replace('/messages')">先不授权</button>
      </template>

      <template v-else-if="status === 'busy'">
        <div class="nc-invite__ok nc-pair__spin">···</div>
        <div class="nc-invite__name">正在把授权送过去…</div>
        <p class="nc-hint">稍等一下，不用重复点。</p>
      </template>

      <template v-else-if="status === 'done'">
        <div class="nc-invite__ok">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
        </div>
        <div class="nc-invite__name">已重新授权</div>
        <p class="nc-hint">{{ msg }}</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-5" @click="router.replace('/messages')">回去</button>
      </template>

      <template v-else>
        <div class="nc-invite__ok nc-u-danger">×</div>
        <div class="nc-invite__name">没能授权</div>
        <p class="nc-hint nc-warn">{{ msg }}</p>
        <button v-if="store.myPub && deviceId && nonce" class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-5" @click="status = 'ready'">再试一次</button>
        <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="router.replace('/messages')">回去</button>
      </template>
    </div>
  </section>
</template>

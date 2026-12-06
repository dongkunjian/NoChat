<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { parseCard } from '../core/friend'

const route = useRoute()
const router = useRouter()
const store = useAppStore()

const status = ref<'loading' | 'sending' | 'done' | 'error'>('loading')
const msg = ref('')
const greeting = ref('')
const peerName = ref('')
const peerAvatar = ref('')
let code = ''

onMounted(async () => {
  code = String(route.query.c || '')
  if (!code) { status.value = 'error'; msg.value = '这张邀请没带名片，可能链接不完整'; return }
  try {
    const profile = await parseCard(code)
    peerName.value = profile.displayName || '未命名好友'
    peerAvatar.value = profile.avatar || ''
    status.value = 'sending'
  } catch (e) {
    status.value = 'error'
    msg.value = e instanceof Error ? e.message : '这张邀请看不懂'
    return
  }
  // 留一瞬给「我是谁」，不填也照发——不用点任何确认按钮
  await new Promise(r => setTimeout(r, 800))
  await send()
})

async function send() {
  try {
    await store.sendFriendRequest(code, greeting.value.trim())
    status.value = 'done'
  } catch {
    status.value = 'error'
    msg.value = '网络没连上，稍后再试'
  }
}
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="router.replace('/messages')">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
      <span class="nc-header__title">发送好友请求</span>
      <span class="nc-header__spacer"></span>
    </header>

    <div class="nc-invite">
      <div v-if="status === 'loading'" class="nc-hint">正在读朋友的名片…</div>

      <template v-else-if="status === 'sending'">
        <span class="nc-avatar nc-avatar--lg nc-invite__avatar">
          <img v-if="peerAvatar" :src="peerAvatar" :alt="peerName" />
          <template v-else>{{ peerName.slice(0, 1) }}</template>
        </span>
        <div class="nc-invite__name">{{ peerName }}</div>
        <p class="nc-hint">正在发送… 不用点确认，马上就发出去了。</p>
        <div class="nc-invite__form">
          <label class="nc-label">我是谁（可选，可留空）</label>
          <input v-model="greeting" class="nc-input" placeholder="例如：我是小张" maxlength="60" />
          <p class="nc-hint">想说一句就写在上面，不写也照样发出。</p>
        </div>
      </template>

      <template v-else-if="status === 'done'">
        <div class="nc-invite__ok">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
        </div>
        <div class="nc-invite__name">已向 {{ peerName }} 发出好友请求，等对方通过</div>
        <p class="nc-hint">对方通过之后，你们才会在彼此的通讯录里。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-5" @click="router.replace('/messages')">回去</button>
      </template>

      <template v-else>
        <div class="nc-invite__ok nc-u-danger">×</div>
        <div class="nc-invite__name">没能发出请求</div>
        <p class="nc-hint nc-warn">{{ msg }}</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" @click="send">重试</button>
        <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-2" @click="router.replace('/messages')">回去</button>
      </template>
    </div>
  </section>
</template>

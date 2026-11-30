<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { parseCard } from '../core/friend'

const route = useRoute()
const router = useRouter()
const store = useAppStore()

const status = ref<'loading' | 'need-name' | 'done' | 'error'>('loading')
const msg = ref('')
const remark = ref('')
const peerName = ref('')

async function finish() {
  const code = String(route.query.c || '')
  if (!code) { status.value = 'error'; msg.value = '这张邀请没带名片，可能链接不完整'; return }
  try {
    const profile = await parseCard(code)
    peerName.value = profile.displayName || profile.pubkey.slice(0, 8)
    status.value = 'need-name'
  } catch (e) {
    status.value = 'error'
    msg.value = e instanceof Error ? e.message : '这张邀请看不懂'
  }
}

async function confirm() {
  const code = String(route.query.c || '')
  try {
    await store.addFriend(code, remark.value)
    status.value = 'done'
  } catch (e) {
    status.value = 'error'
    msg.value = e instanceof Error ? e.message : '没加上，再试一次'
  }
}

onMounted(finish)
</script>

<template>
  <section class="nc-page">
    <header class="nc-topbar">
      <button class="nc-icon-btn" aria-label="返回" @click="router.replace('/messages')">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
      <span class="nc-topbar__title">添加好友</span>
      <span class="nc-header__spacer"></span>
    </header>

    <div class="nc-invite">
      <div v-if="status === 'loading'" class="nc-hint">正在读朋友的名片…</div>

      <template v-else-if="status === 'need-name'">
        <div class="nc-invite__avatar">{{ peerName.slice(0, 1) }}</div>
        <div class="nc-invite__name">{{ peerName }}</div>
        <p class="nc-hint">朋友想加你为好友。给对方起个备注吧，只存在你自己手机上。</p>
        <div class="nc-invite__form">
          <input v-model="remark" class="nc-input" placeholder="例如：小张（可留空）" />
          <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-4" @click="confirm">确认添加</button>
          <p class="nc-hint nc-u-mt-3">好习惯：确认前当面对一下，或通个电话，确保是本人。</p>
        </div>
      </template>

      <template v-else-if="status === 'done'">
        <div class="nc-invite__ok">✓</div>
        <div class="nc-invite__name">加上啦</div>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-5" @click="router.replace('/messages')">去聊天</button>
      </template>

      <template v-else>
        <div class="nc-invite__ok nc-u-danger">×</div>
        <div class="nc-invite__name">没能添加</div>
        <p class="nc-hint nc-warn">{{ msg }}</p>
      </template>
    </div>
  </section>
</template>

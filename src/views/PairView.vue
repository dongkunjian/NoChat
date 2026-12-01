<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { restoreFromPhrase } from '../core/identity'

const route = useRoute()
const router = useRouter()
const store = useAppStore()

const status = ref<'working' | 'done' | 'error'>('working')
const msg = ref('正在把你的身份带到这台设备…')
const detail = ref('')

onMounted(async () => {
  const phrase = String(route.query.p || '').trim()
  if (phrase.split(/\s+/).filter(Boolean).length !== 12) {
    status.value = 'error'
    msg.value = '这张配对码不完整，可能链接被截断了'
    detail.value = '可以改用你当初抄好的 12 个恢复词，自己输入。'
    return
  }
  try {
    await restoreFromPhrase(phrase)
    await store.init()
    // 配过对的设备不再持有本机管理凭据，只记下主设备凭据
    await store.becomeSecondary(String(route.query.k || ''))
    store.startListening()
    const backup = await store.restoreBackup()
    detail.value = backup
      ? `已带回 ${backup.contacts} 位好友${backup.groups ? `、${backup.groups} 个群` : ''}；聊天记录不会带过来。`
      : '身份已带过来；原设备没有可带回的通讯录备份。'
    status.value = 'done'
    msg.value = '配对好了，正在进去…'
    if (backup?.contacts) sessionStorage.setItem('nochat_pair_notice', `已带回 ${backup.contacts} 位好友`)
    await new Promise(r => setTimeout(r, 800))
    router.replace('/messages')
  } catch (e) {
    status.value = 'error'
    msg.value = e instanceof Error ? e.message : '没能把身份带过来，请再试一次'
    detail.value = '也可以改用当初抄好的恢复词，手动找回。'
    sessionStorage.removeItem('nochat_pair_notice')
  }
})
</script>

<template>
  <section class="nc-page">
    <header class="nc-topbar">
      <span class="nc-header__spacer"></span>
      <span class="nc-topbar__title">在新设备上继续用</span>
      <span class="nc-header__spacer"></span>
    </header>

    <div class="nc-invite">
      <div class="nc-warning-box nc-u-mb-5">
        恢复码等于你的身份。只扫自己设备的配对码，别扫别人发来的码。
      </div>

      <template v-if="status === 'working'">
        <div class="nc-invite__ok nc-pair__spin">···</div>
        <div class="nc-invite__name">{{ msg }}</div>
        <p class="nc-hint">身份和通讯录正在过来，聊天记录只留在原来那台设备上。</p>
      </template>

      <template v-else-if="status === 'done'">
        <div class="nc-invite__ok">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
        </div>
        <div class="nc-invite__name">{{ msg }}</div>
        <p class="nc-hint">{{ detail }}</p>
      </template>

      <template v-else>
        <div class="nc-invite__ok nc-u-danger">×</div>
        <div class="nc-invite__name">没能配对</div>
        <p class="nc-hint nc-warn">{{ msg }}</p>
        <p class="nc-hint">{{ detail }}</p>
        <button class="nc-btn nc-btn--primary nc-btn--block nc-u-mt-5" @click="router.replace('/recovery')">我有恢复码，手动输入</button>
      </template>
    </div>
  </section>
</template>

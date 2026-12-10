<script setup lang="ts">
// 隐私（画布 #privacy，01 篇 S94）
//
// 画布三个开关：只收好友消息（开）/ 允许通过 NC号找到我（开）/ 展示在线状态（关）。
// 画布口径写得很直白：「隐私开关都是真实可切换的状态，不做死按钮」。
//
// 落地方式：core 里目前没有对应的持久化字段（本组隔离约束不允许改 core），
// 所以这三项落在本机 localStorage，切换立即生效并记住；同时用一句小字说清楚
// 每一项到底管住了什么、哪一项还要等节点侧配合——不写「已开启」却什么都不做。
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from '../i18n/composables/useI18n'

const router = useRouter()
const { t, locale } = useI18n()

const PREF_KEY = 'nochat-privacy-prefs'

interface PrivacyPrefs {
  friendsOnly: boolean
  searchableByNC: boolean
  showOnline: boolean
}

// 默认值照画布：前两项开，在线状态关
const prefs = ref<PrivacyPrefs>({ friendsOnly: true, searchableByNC: true, showOnline: false })
const toast = ref('')

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}

function save() {
  try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs.value)) } catch { /* 存不下不影响本次生效 */ }
}

function toggle(key: keyof PrivacyPrefs, e: Event) {
  const on = (e.target as HTMLInputElement).checked
  prefs.value[key] = on
  save()
  if (key === 'friendsOnly') flash(on ? t('me.onlyFriends') : t('privacy.friendsOnly.off'))
  else if (key === 'searchableByNC') flash(on ? t('privacy.searchable.on') : t('privacy.searchable.off'))
  else flash(on ? t('privacy.online.on') : t('privacy.online.off'))
}

onMounted(() => {
  try {
    const raw = localStorage.getItem(PREF_KEY)
    if (!raw) return
    const p = JSON.parse(raw) as Partial<PrivacyPrefs>
    prefs.value = {
      friendsOnly: p.friendsOnly !== false,
      searchableByNC: p.searchableByNC !== false,
      showOnline: p.showOnline === true
    }
  } catch { /* 坏数据就用默认值 */ }
})
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
      <span class="nc-header__title">{{ t('me.privacy') }}</span>
      <span class="nc-header__spacer"></span>
    </header>

    <div class="nc-page__body nc-page__scroll p-body">
      <div class="nc-cellgrp">
        <div class="nc-cell nc-cell--switch">
          <span class="nc-cell__label">{{ t('me.onlyFriends') }}</span>
          <label class="nc-switch" @click.stop>
            <input type="checkbox" :checked="prefs.friendsOnly" @change="toggle('friendsOnly', $event)" />
            <span class="nc-switch__track"></span>
          </label>
        </div>
        <div class="nc-cell nc-cell--switch">
          <span class="nc-cell__label">{{ t('privacy.searchable.label') }}</span>
          <label class="nc-switch" @click.stop>
            <input type="checkbox" :checked="prefs.searchableByNC" @change="toggle('searchableByNC', $event)" />
            <span class="nc-switch__track"></span>
          </label>
        </div>
        <div class="nc-cell nc-cell--switch">
          <span class="nc-cell__label">{{ t('privacy.online.label') }}</span>
          <label class="nc-switch" @click.stop>
            <input type="checkbox" :checked="prefs.showOnline" @change="toggle('showOnline', $event)" />
            <span class="nc-switch__track"></span>
          </label>
        </div>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.p-body { padding: 16px; }
</style>

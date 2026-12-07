<script setup lang="ts">
// 账号与安全（画布 #account-security，01 篇 S93）
//
// 画布三行：
//   身份码        → 右侧「再次查看需验证 ›」→ 门禁页 /me/phrase（刷脸/指纹验过才看得到）
//   登录设备      → 右侧「N 台 ›」          → /devices（可远程下线）
//   新设备登录需验证 → 开关（默认开）
//
// 术语铁律：写「身份码」，不写「恢复码 / 助记词」。
// 设备台数取真实的 store.deviceList（不含已移出的条目），不是写死的 1。
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'

const router = useRouter()
const store = useAppStore()
const { t, locale } = useI18n()

// 新设备验证偏好：本机保存，默认开。core 里没有对应字段，所以只落在本机、不上传。
const VERIFY_KEY = 'nochat-newdevice-verify'
const verifyNewDevice = ref(true)
const toast = ref('')

/** 在用的设备台数（status === 'removed' 的不算，口径与 DevicesView 的 activeCount 一致） */
const deviceCount = computed(() => {
  const list = store.deviceList || []
  return list.filter(d => d.status !== 'removed').length || list.length
})

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}

function toggleVerify(e: Event) {
  const on = (e.target as HTMLInputElement).checked
  verifyNewDevice.value = on
  try { localStorage.setItem(VERIFY_KEY, on ? '1' : '0') } catch { /* 存不下不影响本次 */ }
  flash(on ? t('security.device.verifyOn') : t('security.device.verifyOff'))
}

onMounted(() => {
  try {
    const raw = localStorage.getItem(VERIFY_KEY)
    if (raw !== null) verifyNewDevice.value = raw !== '0'
  } catch { /* 读不到就用默认（开） */ }
})
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
      <span class="nc-header__title">{{ t('me.account') }}</span>
      <span class="nc-header__spacer"></span>
    </header>

    <div class="nc-page__body nc-page__scroll c-body">
      <div class="nc-cellgrp">
        <div class="nc-cell" role="button" tabindex="0" @click="router.push('/me/phrase')">
          <span class="nc-cell__label">{{ t('security.identityCode.label') }}</span>
          <span class="nc-cell__value">{{ t('security.identityCode.recheckHint') }}</span>
          <svg class="nc-cell__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </div>
        <div class="nc-cell" role="button" tabindex="0" @click="router.push('/devices')">
          <span class="nc-cell__label">{{ t('security.device.label') }}</span>
          <span class="nc-cell__value">{{ t('security.device.count', { count: deviceCount }) }}</span>
          <svg class="nc-cell__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </div>
        <div class="nc-cell nc-cell--switch">
          <span class="nc-cell__label">{{ t('security.device.verifyRequired') }}</span>
          <label class="nc-switch" @click.stop>
            <input type="checkbox" :checked="verifyNewDevice" @change="toggleVerify" />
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
.c-body { padding: 16px; }
</style>

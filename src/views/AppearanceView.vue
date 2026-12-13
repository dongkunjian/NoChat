<script setup lang="ts">
// 外观设置 · 二级页（老板反馈问题12/14：外观三选项进二级页，不能在「我」一级铺一大块）。
// 字体大小已迁往独立滑块页 /settings/font（老板 2026-12-12：微信式 7 档实时预览），
// 本页只留主题三选，点击即生效、纯本地。
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { getThemePref, setThemePref, type ThemePref } from '../core/theme'
import { useI18n } from '../i18n/composables/useI18n'

const router = useRouter()
const { t } = useI18n()
const themePref = ref<ThemePref>('system')

const themeOptions: { value: ThemePref; label: string }[] = [
  { value: 'system', label: t('settings.theme.system') },
  { value: 'light', label: t('settings.theme.light') },
  { value: 'dark', label: t('settings.theme.dark') }
]

function chooseTheme(v: ThemePref) { setThemePref(v); themePref.value = v }

onMounted(() => {
  themePref.value = getThemePref()
})
</script>

<template>
  <section class="nc-page">
    <header class="nc-header">
      <button class="nc-icon-btn" :aria-label="t('aria.back')" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ t('aria.appearance') }}</span>
    </header>

    <div class="nc-page__body nc-page__scroll nc-u-p-4">
      <!-- 主题三档 -->
      <div class="nc-card">
        <div class="nc-u-title-primary nc-u-mb-3">{{ t('appearance.theme') }}</div>
        <div class="nc-theme-picker">
          <button v-for="o in themeOptions" :key="o.value"
            class="nc-theme-picker__btn" :class="{ 'nc-theme-picker__btn--on': themePref === o.value }"
            @click="chooseTheme(o.value)">{{ o.label }}</button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
// 设置 · 语言（画布 #settings-language，01 篇 S91 / 07 篇 §2.4）
//
// 画布三行：简体中文（✓）/ 繁體中文（右侧空）/ English，点任一行回设置页。
// 现状：项目自带轻量 i18n 只落地了 zh-CN 与 en，繁體中文词条表还没有。
// 这一行**按画布保留、右侧留空**（视觉一票否决，不额外加字），点它给一句 toast，
// 不假装能切，也不去改 i18n 模块（本组隔离约束）。
//
// 选中即生效、即返回：setLocale 是即时的（不刷页、不动身份/数据），随后 push('/settings')。
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from '../i18n/composables/useI18n'
import type { Locale } from '../i18n/types'

const router = useRouter()
const { t, locale, setLocale } = useI18n()

interface Row {
  key: string
  label: string
  /** null = 这一行暂不支持，点了只给提示 */
  value: Locale | null
}

const rows = computed<Row[]>(() => [
  { key: 'zh-CN', label: t('settings.language.zhCN'), value: 'zh-CN' },
  { key: 'zh-TW', label: t('settings.language.zhTW'), value: null },
  { key: 'en', label: t('settings.language.en'), value: 'en' }
])

const toast = ref('')
const current = computed(() => locale.value)

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 2600)
}

function pick(row: Row) {
  if (!row.value) { flash(t('settings.language.zhTW.pending')); return }
  if (row.value !== current.value) setLocale(row.value)
  router.push('/settings')
}
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
      <span class="nc-header__title">{{ t('settings.language') }}</span>
      <span class="nc-header__spacer"></span>
    </header>

    <div class="nc-page__body nc-page__scroll l-body">
      <div class="nc-cellgrp">
        <div v-for="row in rows" :key="row.key" class="nc-cell"
          :class="{ 'l-cell--off': !row.value }"
          role="button" tabindex="0" @click="pick(row)">
          <span class="nc-cell__label">{{ row.label }}</span>
          <!-- 画布：只有当前语言有勾，其余右侧留空 -->
          <span v-if="row.value && current === row.value" class="l-check" aria-label="当前语言">✓</span>
        </div>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.l-body { padding: 16px; }

/* 画布：当前语言的勾走 --brand-deep（这里用同族的 --primary-deep） */
.l-check { color: var(--primary-deep); font-size: 16px; font-weight: 600; flex: none; }

/* 暂未支持的那行灰掉，但位置与行高不变（画布画了三行） */
.l-cell--off .nc-cell__label { color: var(--text-tertiary); }
</style>

<script setup lang="ts">
import NcIcon from '../components/NcIcon.vue'
// 隐私（设计稿 NC-PC-17 / NC-TAB-17 / 手机版）
//
// 默认已经很保守，你可以再收紧一点。
// 第一组「谁能找到我」：通过 NC 号加我 / 通过二维码加我 / 在遇见广场被看到
// 第二组「消息」：显示消息内容预览 / 发送已读回执 / 接收离线消息
// 开关落本机 localStorage（core/privacy-prefs.ts），切换立即生效并记住：
// 读回执开关真的决定 ChatView 是否发已读回执；预览开关真的决定消息列表是否显示正文。
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from '../i18n/composables/useI18n'
import { PRIVACY_DEFAULTS, readPrivacyPrefs, writePrivacyPrefs, type PrivacyPrefs } from '../core/privacy-prefs'

const router = useRouter()
const { t } = useI18n()

const prefs = ref<PrivacyPrefs>({ ...PRIVACY_DEFAULTS })
const toast = ref('')

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}

function toggle(key: keyof PrivacyPrefs, e: Event) {
  const on = (e.target as HTMLInputElement).checked
  prefs.value = { ...prefs.value, [key]: on }
  writePrivacyPrefs(prefs.value)
  const labels: Record<keyof PrivacyPrefs, string> = {
    byNC: '通过 NC 号加我',
    byQR: '通过二维码加我',
    inPlaza: '在遇见广场被看到',
    preview: '显示消息内容预览',
    readReceipt: '发送已读回执',
    offlineMsg: '接收离线消息',
  }
  flash(`${labels[key]}：${on ? '已开启' : '已关闭'}`)
}

onMounted(() => { prefs.value = readPrivacyPrefs() })
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <NcIcon name="arrow-left" :size="20" />
      </button>
      <span class="nc-header__title">{{ t('me.privacy') }}</span>
      <span class="nc-header__spacer"></span>
    </header>

    <div class="nc-page__body nc-page__scroll p-body">
      <p class="nc-hint pv-lead">默认已经很保守，你可以再收紧一点。</p>

      <div class="pv-group">
        <div class="pv-group__head">
          <span class="pv-group__title">谁能找到我</span>
          <span class="pv-group__sub">NC 号 · 二维码 · 广场</span>
        </div>
        <div class="nc-cellgrp">
          <div class="nc-cell nc-cell--switch">
            <span class="nc-cell__label">通过 NC 号加我</span>
            <label class="nc-switch" @click.stop>
              <input type="checkbox" :checked="prefs.byNC" aria-label="通过 NC 号加我" @change="toggle('byNC', $event)" />
              <span class="nc-switch__track"></span>
            </label>
          </div>
          <div class="nc-cell nc-cell--switch">
            <span class="nc-cell__label">通过二维码加我</span>
            <label class="nc-switch" @click.stop>
              <input type="checkbox" :checked="prefs.byQR" aria-label="通过二维码加我" @change="toggle('byQR', $event)" />
              <span class="nc-switch__track"></span>
            </label>
          </div>
          <div class="nc-cell nc-cell--switch">
            <span class="nc-cell__label">在遇见广场被看到</span>
            <label class="nc-switch" @click.stop>
              <input type="checkbox" :checked="prefs.inPlaza" aria-label="在遇见广场被看到" @change="toggle('inPlaza', $event)" />
              <span class="nc-switch__track"></span>
            </label>
          </div>
        </div>
      </div>

      <div class="pv-group">
        <div class="pv-group__head">
          <span class="pv-group__title">消息</span>
          <span class="pv-group__sub">预览 · 已读 · 离线</span>
        </div>
        <div class="nc-cellgrp">
          <div class="nc-cell nc-cell--switch">
            <span class="nc-cell__label">显示消息内容预览</span>
            <label class="nc-switch" @click.stop>
              <input type="checkbox" :checked="prefs.preview" aria-label="显示消息内容预览" @change="toggle('preview', $event)" />
              <span class="nc-switch__track"></span>
            </label>
          </div>
          <div class="nc-cell nc-cell--switch">
            <span class="nc-cell__label">发送已读回执</span>
            <label class="nc-switch" @click.stop>
              <input type="checkbox" :checked="prefs.readReceipt" aria-label="发送已读回执" @change="toggle('readReceipt', $event)" />
              <span class="nc-switch__track"></span>
            </label>
          </div>
          <div class="nc-cell nc-cell--switch">
            <span class="nc-cell__label">接收离线消息</span>
            <label class="nc-switch" @click.stop>
              <input type="checkbox" :checked="prefs.offlineMsg" aria-label="接收离线消息" @change="toggle('offlineMsg', $event)" />
              <span class="nc-switch__track"></span>
            </label>
          </div>
        </div>
        <p class="nc-hint pv-foot">关掉「发送已读回执」，对方就看不到你有没有读。</p>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.p-body { padding: 16px; }
.pv-lead { margin: 0 0 14px; }
.pv-group { margin-bottom: 18px; }
.pv-group__head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin: 0 2px 8px; }
.pv-group__title { font-size: 14px; font-weight: 600; color: var(--text); }
.pv-group__sub { font-size: 12px; color: var(--text-tertiary); }
.pv-foot { margin: 10px 2px 0; }

/* UI 接线批次3：顶栏 / 列表 / 按钮统一走设计 Token */
.nc-header { min-height: 48px; background: var(--surface); border-bottom: 1px solid var(--row-line); }
.nc-header__title { font-size: 17px; font-weight: 600; color: var(--text); }
.nc-icon-btn { min-width: 44px; min-height: 44px; color: var(--text); }
.nc-cellgrp { border-radius: 12px; overflow: hidden; }
.nc-cell { min-height: 52px; font-size: 15px; }
.nc-hint { font-size: 13px; line-height: 1.7; color: var(--text-secondary); }
</style>

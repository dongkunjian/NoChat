<script setup lang="ts">
// 关于 NoChat（画布 #about-nc，01 篇 S92）
//
// 画布三行：版本 / 端到端加密（密钥只在本机）/ 开源许可（MIT）。
// 01 篇 S92 要求这一屏再补两件真事：**检查更新** 与 **开源地址**（地址可点复制）。
// 所以下面在画布三行之后多一组「检查更新 + 开源地址」，不放任何宣传语。
//
// 版本号单一来源：import { VERSION } from '../core/update'，绝不在模板里写死 v0.4.0
// （01 篇 §5.2「禁止写死两份」）。
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { checkUpdate, VERSION, type UpdateInfo } from '../core/update'

const router = useRouter()

const checking = ref(false)
const info = ref<UpdateInfo | null>(null)
const checkMsg = ref('')
const toast = ref('')

const REPO_URL = 'https://github.com/dongkunjian/NoChat'

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}

async function copyRepo() {
  try {
    await navigator.clipboard.writeText(REPO_URL)
    flash('开源地址已复制')
  } catch {
    flash('复制没成功，请手动复制')
  }
}

async function doCheck() {
  if (checking.value) return
  checking.value = true
  checkMsg.value = ''
  info.value = null
  try {
    const r = await checkUpdate()
    if (!r) { checkMsg.value = '暂时没联系上新版本，稍后再试试'; return }
    info.value = r
    checkMsg.value = r.hasUpdate ? `有新版本 v${r.latest}` : '已经是最新版'
  } catch {
    checkMsg.value = '暂时没联系上新版本，稍后再试试'
  } finally {
    checking.value = false
  }
}

function openRelease() {
  const url = info.value?.url
  if (!url) return
  try { window.open(url, '_blank', 'noopener') } catch { flash('打不开链接，请手动访问') }
}
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
      <span class="nc-header__title">关于 NoChat</span>
      <span class="nc-header__spacer"></span>
    </header>

    <div class="nc-page__body nc-page__scroll a-body">
      <div class="nc-cellgrp">
        <div class="nc-cell">
          <span class="nc-cell__label">版本</span>
          <span class="nc-cell__value">v{{ VERSION }}</span>
        </div>
        <div class="nc-cell">
          <span class="nc-cell__label">端到端加密</span>
          <span class="nc-cell__value">密钥只在本机</span>
        </div>
        <div class="nc-cell">
          <span class="nc-cell__label">开源许可</span>
          <span class="nc-cell__value">MIT</span>
        </div>
      </div>

      <div class="nc-cellgrp">
        <div class="nc-cell" role="button" tabindex="0" @click="doCheck">
          <span class="nc-cell__label">检查更新</span>
          <span class="nc-cell__value">{{ checking ? '正在看…' : '' }}</span>
          <svg class="nc-cell__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </div>
        <div class="nc-cell" role="button" tabindex="0" @click="copyRepo">
          <span class="nc-cell__label">开源地址</span>
          <span class="nc-cell__value">点这里复制</span>
          <svg class="nc-cell__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </div>
      </div>

      <!-- 结果放单独一行：.nc-cell__value 是单行省略号，塞不下「已是最新版」这类话 -->
      <p v-if="checkMsg" class="nc-hint a-note">{{ checkMsg }}</p>

      <button v-if="info?.hasUpdate" class="nc-btn nc-btn--primary nc-btn--block a-dl" @click="openRelease">
        去下载 v{{ info.latest }}
      </button>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.a-body { padding: 16px; }

.a-note { margin: 0 0 var(--space-2); word-break: break-all; }

.a-dl { margin-top: var(--space-3); }
</style>

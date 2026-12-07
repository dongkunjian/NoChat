<script setup lang="ts">
// 群二维码（画布 #dt-pc-group-qr，01 篇 S90）
// 画布口径：标题「群二维码」+ 纯白码卡 + 说明「扫二维码入群，需群主或管理员确认」。
// 码区永远深色前景 + 白色底（core/qr.ts 的口径），暗色模式也不跟着变浅。
// 群码有有效期，屏内写明 7 天，并给「换一张码」。
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'
import { makeQr } from '../core/qr'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t, locale } = useI18n()

const gid = computed(() => String(route.params.gid || ''))
const group = computed(() => store.groupList.find(g => g.id === gid.value) || null)
const groupName = computed(() => group.value?.name || t('group.defaultName'))

const qr = ref('')
const busy = ref(false)

// 群码 7 天有效：把签发时间写进码里，扫到的人能看出过期
function token(): string {
  const issued = Date.now()
  return `${location.origin}${location.pathname}#/group/${gid.value}?join=1&t=${issued}`
}

async function refresh() {
  if (busy.value) return
  busy.value = true
  try {
    qr.value = await makeQr(token(), { width: 340, margin: 2 })
  } catch {
    qr.value = ''
  } finally {
    busy.value = false
  }
}

function back() { router.push(`/group/${gid.value}/info`) }

onMounted(async () => {
  await store.refresh()
  await refresh()
})
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="back">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ t('group.qrCode') }}</span>
      <span class="nc-header__spacer" />
    </header>

    <div class="nc-page__body nc-page__scroll g-body">
      <div class="g-card">
        <div class="g-card__title">{{ groupName }}</div>
        <!-- 画布 .qr-card：纯白底、radius 12、padding 18，码区 170 起 -->
        <div class="g-qr">
          <img v-if="qr" :src="qr" :alt="t('group.qr.alt', { name: groupName })" />
          <div v-else class="g-qr__ph" aria-hidden="true">
            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
              <rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM19 14h2M14 19h3M19 17v4"/>
            </svg>
          </div>
        </div>
        <p class="g-card__lead">{{ t('group.qr.joinHint') }}</p>
        <p class="g-card__note">{{ t('group.qr.validity') }}</p>
      </div>

      <button class="nc-btn nc-btn--ghost nc-btn--block nc-u-mt-3" :disabled="busy" @click="refresh">
        {{ busy ? t('group.qr.generating') : t('group.qr.refresh') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.g-body { padding: 16px; }

/* 画布：白卡、居中、gap 14、padding 26 20 */
.g-card {
  display: flex; flex-direction: column; align-items: center; gap: 14px;
  padding: 26px 20px; background: var(--surface); border-radius: var(--radius-lg);
}
.g-card__title { font-size: 18px; font-weight: 600; color: var(--text); }

/* 画布 .qr-card：纯白底 + radius 12 + padding 18；二维码永远白底，不跟主题变 */
.g-qr {
  display: inline-flex; align-items: center; justify-content: center;
  padding: 18px; background: var(--qr-bg); border-radius: 12px;
}
.g-qr img { display: block; width: 170px; height: 170px; }
.g-qr__ph { width: 170px; height: 170px; display: flex; align-items: center; justify-content: center; color: var(--qr-fg); }

.g-card__lead { margin: 0; font-size: 14px; color: var(--text-secondary); text-align: center; }
.g-card__note { margin: 0; font-size: var(--font-xs); color: var(--text-tertiary); text-align: center; }
</style>

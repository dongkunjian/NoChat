<script setup lang="ts">
// 编辑群公告（画布 #group-notice-edit，01 篇 S28）
// 画布口径：navbar「编辑群公告」+ 右侧「保存」；白底 textarea（min-height 180、radius 11、
// 描边 --border、padding 14、14 号、行高 1.8、不可拉伸）；底部一行提示。
// 空公告保存要二次确认；core 侧 setGroupAnnouncement 截断 300 字，这里按 300 提示而不是 500。
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t, locale } = useI18n()

const gid = computed(() => String(route.params.gid || ''))
const group = computed(() => store.groupList.find(g => g.id === gid.value) || null)

const LIMIT = 300
const text = ref('')
const busy = ref(false)
const error = ref('')
const confirmEmpty = ref(false)

const left = computed(() => LIMIT - text.value.length)
const canSave = computed(() => !busy.value && text.value.length <= LIMIT)

function back() { router.push(`/group/${gid.value}/notice`) }

async function save() {
  if (busy.value) return
  if (!text.value.trim()) { confirmEmpty.value = true; return }
  await commit()
}

async function commit() {
  confirmEmpty.value = false
  error.value = ''
  busy.value = true
  try {
    await store.setGroupAnnouncement(gid.value, text.value.slice(0, LIMIT))
    back()
  } catch {
    error.value = t('group.noticeEdit.fail')
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  await store.refresh()
  text.value = group.value?.announcement || ''
})
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="back">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ t('group.noticeEdit.title') }}</span>
      <button class="g-save" :disabled="!canSave" @click="save">{{ busy ? t('common.saving') : t('common.save') }}</button>
    </header>

    <div class="nc-page__body nc-page__scroll g-body">
      <textarea
        v-model="text"
        class="g-textarea"
        :maxlength="LIMIT"
        :placeholder="t('group.noticeEdit.placeholder')"
      />

      <div class="g-meta">
        <span class="nc-hint g-hint">{{ t('group.noticeEdit.hint', { n: LIMIT }) }}</span>
        <span class="g-count" :class="{ 'g-count--warn': left <= 20 }">{{ t('group.noticeEdit.left', { n: left }) }}</span>
      </div>

      <p v-if="error" class="nc-hint g-error">{{ error }}</p>
    </div>

    <div v-if="confirmEmpty" class="nc-overlay nc-overlay--center" @click.self="confirmEmpty = false">
      <div class="g-confirm">
        <div class="g-confirm__body">
          <b>{{ t('group.noticeEdit.clearConfirmTitle') }}</b>
          {{ t('group.noticeEdit.clearConfirmDesc') }}
        </div>
        <div class="g-confirm__btns">
          <button @click="confirmEmpty = false">{{ t('common.cancel') }}</button>
          <button class="g-confirm__danger" @click="commit">{{ t('group.noticeEdit.clear') }}</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.g-body { padding: 16px; }

/* 画布 navbar .act：右侧文字、--brand-deep、15 号 */
.g-save {
  margin-left: auto; border: 0; background: transparent; padding: 0;
  font-size: 15px; color: var(--primary-strong); cursor: pointer; font-family: inherit;
}
.g-save:disabled { color: var(--text-tertiary); cursor: default; }

/* 画布 textarea：宽 100%、min-height 180、白底、1px --border、radius 11、
   padding 14、14 号、行高 1.8、resize none */
.g-textarea {
  display: block; width: 100%; min-height: 180px; padding: 14px;
  background: var(--surface); border: 1px solid var(--border); border-radius: 11px;
  font-size: 14px; line-height: 1.8; color: var(--text);
  font-family: inherit; resize: none; outline: none;
}
.g-textarea::placeholder { color: var(--text-tertiary); }
.g-textarea:focus { border-color: var(--primary); }

.g-meta { display: flex; align-items: flex-start; gap: 10px; margin-top: 10px; }
.g-hint { flex: 1; min-width: 0; margin: 0; }
.g-count { flex: 0 0 auto; font-size: var(--font-xs); color: var(--text-tertiary); }
.g-count--warn { color: var(--danger); }
.g-error { margin: 10px 0 0; color: var(--danger); }

/* 画布 .confirm-sheet：左右 24、radius 14、正文 padding 24 20 居中、按钮等分 */
.g-confirm {
  width: calc(100% - 48px); background: var(--surface); border-radius: 14px;
  overflow: hidden; box-shadow: var(--shadow-raised);
}
.g-confirm__body {
  padding: 24px 20px; text-align: center; font-size: 15px;
  color: var(--text); line-height: 1.7;
}
.g-confirm__body b { display: block; font-size: 16px; margin-bottom: 6px; }
.g-confirm__btns { display: flex; border-top: 1px solid var(--row-line); }
.g-confirm__btns button {
  flex: 1; padding: 14px; border: 0; background: transparent;
  font-size: 15px; color: var(--text-secondary); cursor: pointer; font-family: inherit;
}
.g-confirm__btns button + button { border-left: 1px solid var(--row-line); }
.g-confirm__danger { color: var(--danger); font-weight: 600; }
</style>

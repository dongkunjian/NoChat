<script setup lang="ts">
// 群名称（画布 #group-name-edit，01 篇 S95）
// 画布口径：navbar「群名称」；两行 nc-input——第一行「当前：产品讨论群」灰字实心（filled 变黑字）、
// 第二行占位「输入新的群名称」；底部整宽实心「保存」→ 群管理。
// 画布 caption 写「最多 16 个字」，01 篇表格写 2–20 字：按表格的 2–20 校验，上限取 20。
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
const current = computed(() => group.value?.name || t('group.defaultName'))

const LIMIT = 20
const MIN = 2
const name = ref('')
const busy = ref(false)
const error = ref('')

const trimmed = computed(() => name.value.trim())
const canSave = computed(() => !busy.value && trimmed.value.length >= MIN && trimmed.value.length <= LIMIT)

function back() { router.push(`/group/${gid.value}/manage`) }

async function save() {
  if (busy.value) return
  if (trimmed.value.length < MIN) { error.value = t('group.nameEdit.min', { n: MIN }); return }
  if (trimmed.value.length > LIMIT) { error.value = t('group.nameEdit.max', { n: LIMIT }); return }
  if (trimmed.value === current.value) { back(); return }
  error.value = ''
  busy.value = true
  try {
    await store.renameGroup(gid.value, trimmed.value)
    back()
  } catch {
    error.value = t('group.nameEdit.fail')
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  await store.refresh()
})
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="back">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ t('group.name.short') }}</span>
      <span class="nc-header__spacer" />
    </header>

    <div class="nc-page__body nc-page__scroll g-body">
      <!-- 画布 .nc-input.filled：46 高、radius 9、--row-line 描边、15 号、黑字 -->
      <div class="g-input g-input--filled">{{ t('group.nameEdit.current', { name: current }) }}</div>
      <input
        v-model="name"
        class="g-input"
        :maxlength="LIMIT"
        :placeholder="t('group.nameEdit.placeholder')"
        @keyup.enter="save"
      />

      <p v-if="error" class="nc-hint g-error">{{ error }}</p>
      <p v-else class="nc-hint g-hint">{{ t('group.nameEdit.hint', { min: MIN, max: LIMIT }) }}</p>

      <button class="nc-btn nc-btn--primary nc-btn--block g-btn" :disabled="!canSave" @click="save">
        {{ busy ? t('common.saving') : t('common.save') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.g-body { padding: 16px; }

/* 画布 .nc-input：高 46、radius 9、描边 --row-line、padding 0 14、15 号、下间距 12 */
.g-input {
  display: flex; align-items: center; width: 100%; height: 46px;
  padding: 0 14px; margin-bottom: 12px;
  background: var(--surface); border: 1px solid var(--row-line);
  border-radius: 12px; font-size: 15px; color: var(--text-tertiary);
  font-family: inherit; outline: none;
}
.g-input::placeholder { color: var(--text-tertiary); }
.g-input:focus { border-color: var(--primary); }
/* 画布 .nc-input.filled { color:var(--text) } */
.g-input--filled { color: var(--text); }

.g-hint { margin: 0 2px 16px; }
.g-error { margin: 0 2px 16px; color: var(--danger); }

/* 画布 .btn-solid：整宽、radius 10、padding 14、16-600 */
.g-btn { min-height: 50px; }
</style>

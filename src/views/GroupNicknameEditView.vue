<script setup lang="ts">
// 我在本群的昵称（画布 #group-nickname-edit，01 篇 S96）
// 画布口径：navbar「我在本群的昵称」；两行 nc-input——「当前：阿肯」+ 占位「输入群昵称」；
// 底部整宽实心「保存」→ 群聊信息。
// 只改本群显示名，不动好友备注和全局昵称；core 还没有这个字段，先存本机。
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

// 与群聊信息页同一个键：群昵称按 gid 存一份
const NICKS_KEY = 'nochat-group-nicks'
function readJson<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) as Record<string, T> : {}
  } catch { return {} }
}

const LIMIT = 20
const current = ref('')
const nick = ref('')
const busy = ref(false)
const error = ref('')

const trimmed = computed(() => nick.value.trim())
const canSave = computed(() => !busy.value && trimmed.value.length > 0 && trimmed.value.length <= LIMIT)
const display = computed(() => current.value || t('common.unset'))

function back() { router.push(`/group/${gid.value}/info`) }

async function save() {
  if (busy.value) return
  if (!trimmed.value) { error.value = t('group.nicknameEdit.empty'); return }
  if (trimmed.value.length > LIMIT) { error.value = t('group.nicknameEdit.max', { n: LIMIT }); return }
  error.value = ''
  busy.value = true
  try {
    const map = readJson<string>(NICKS_KEY)
    map[gid.value] = trimmed.value
    localStorage.setItem(NICKS_KEY, JSON.stringify(map))
    back()
  } catch {
    error.value = t('group.nicknameEdit.fail')
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  await store.refresh()
  current.value = String(readJson<string>(NICKS_KEY)[gid.value] || '')
})
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="back">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ t('group.myNickname') }}</span>
      <span class="nc-header__spacer" />
    </header>

    <div class="nc-page__body nc-page__scroll g-body">
      <div class="g-input g-input--filled">{{ t('group.nameEdit.current', { name: display }) }}</div>
      <input
        v-model="nick"
        class="g-input"
        :maxlength="LIMIT"
        :placeholder="t('group.nicknameEdit.placeholder')"
        @keyup.enter="save"
      />

      <p v-if="error" class="nc-hint g-error">{{ error }}</p>
      <p v-else class="nc-hint g-hint">{{ t('group.nicknameEdit.hint') }}</p>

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

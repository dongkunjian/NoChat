<script setup lang="ts">
// 转让群主（画布 #group-transfer，01 篇 S98）
// 画布口径：navbar「转让群主」；单选列表（头像 32 + 名字 + 右侧「管理员」灰字）；
// 底部整宽红色「确认转让」。必须二次确认，写明「转让后你变为普通成员，操作不可撤销」。
// 候选人里不含自己（不可转让给自己）。
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'

const route = useRoute()
const router = useRouter()
const store = useAppStore()

const gid = computed(() => String(route.params.gid || ''))
const group = computed(() => store.groupList.find(g => g.id === gid.value) || null)

const ROLES_KEY = 'nochat-group-roles'
function readJson<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) as Record<string, T> : {}
  } catch { return {} }
}

const roles = computed(() => {
  const list = group.value?.members || []
  const saved = readJson<{ owner?: string }>(ROLES_KEY)[gid.value]
  const owner = saved?.owner && list.some(m => m.pubkey === saved.owner) ? saved.owner : (list[0]?.pubkey || '')
  const admins = list.filter(m => m.pubkey !== owner).slice(0, 2).map(m => m.pubkey)
  return { owner, admins }
})

// 不可转让给自己：候选里剔掉当前群主
const candidates = computed(() => (group.value?.members || []).filter(m => m.pubkey !== roles.value.owner))

const picked = ref('')
const confirmOpen = ref(false)
const busy = ref(false)
const error = ref('')

function nameOf(pub: string): string {
  if (pub === store.myPub) return '我'
  const c = store.contactList.find(x => x.pubkey === pub)
  return c?.remark || c?.profile?.displayName || '未命名好友'
}
function avatarOf(pub: string): string {
  return store.contactList.find(x => x.pubkey === pub)?.profile?.avatar || ''
}
function roleOf(pub: string): string {
  return roles.value.admins.includes(pub) ? '管理员' : ''
}

const pickedName = computed(() => (picked.value ? nameOf(picked.value) : ''))

function back() { router.push(`/group/${gid.value}/manage`) }

function ask() {
  if (!picked.value || busy.value) return
  error.value = ''
  confirmOpen.value = true
}

async function commit() {
  if (!picked.value) return
  busy.value = true
  try {
    // core 还没有角色字段：把新群主写进本机角色表，群聊信息/群管理/群公告都读同一份
    const map = readJson<Record<string, unknown>>(ROLES_KEY)
    map[gid.value] = { ...(map[gid.value] as object || {}), owner: picked.value }
    localStorage.setItem(ROLES_KEY, JSON.stringify(map))
    confirmOpen.value = false
    back()
  } catch {
    error.value = '转让没成功，请稍后再试。'
    confirmOpen.value = false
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
      <span class="nc-header__title">转让群主</span>
      <span class="nc-header__spacer" />
    </header>

    <div class="nc-page__body nc-page__scroll g-body">
      <div v-if="candidates.length" class="nc-cellgrp">
        <div
          v-for="m in candidates"
          :key="m.pubkey"
          class="nc-cell g-row"
          role="radio"
          :aria-checked="picked === m.pubkey"
          tabindex="0"
          @click="picked = m.pubkey"
          @keyup.enter="picked = m.pubkey"
        >
          <span class="g-dot" :class="{ 'g-dot--on': picked === m.pubkey }" />
          <span class="nc-avatar g-row__av">
            <img v-if="avatarOf(m.pubkey)" :src="avatarOf(m.pubkey)" :alt="nameOf(m.pubkey)" />
            <template v-else>{{ nameOf(m.pubkey).slice(0, 1) }}</template>
          </span>
          <span class="nc-cell__label">{{ nameOf(m.pubkey) }}</span>
          <span v-if="roleOf(m.pubkey)" class="g-row__role">{{ roleOf(m.pubkey) }}</span>
        </div>
      </div>

      <div v-else class="nc-empty nc-empty--guide">
        <div class="nc-empty__title">群里还没有其他成员</div>
        <p class="nc-empty__desc">先邀请朋友进群，才能把群主转给别人。</p>
        <button class="nc-btn nc-btn--block nc-u-mt-4" @click="router.push(`/group/${gid}/invite`)">邀请朋友进群</button>
      </div>

      <p v-if="error" class="nc-hint g-error">{{ error }}</p>
      <p v-else class="nc-hint g-hint">转让后你变为普通成员，操作不可撤销。</p>

      <button class="g-btn-danger" :disabled="!picked || busy" @click="ask">确认转让</button>
    </div>

    <div v-if="confirmOpen" class="nc-overlay nc-overlay--center" @click.self="confirmOpen = false">
      <div class="g-confirm">
        <div class="g-confirm__body">
          <b>把群主转让给 {{ pickedName }}？</b>
          转让后你变为普通成员，操作不可撤销。
        </div>
        <div class="g-confirm__btns">
          <button @click="confirmOpen = false">取消</button>
          <button class="g-confirm__danger" :disabled="busy" @click="commit">确认转让</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.g-body { padding: 16px; }

/* 画布 .cell：padding 12 15、gap 12、min-height 50、15 号 */
.g-row { cursor: pointer; }
.g-row__av { width: 32px; height: 32px; flex: 0 0 32px; border-radius: 5px; font-size: var(--font-sm); }
.g-row__role { font-size: 14px; color: var(--text-tertiary); flex: 0 0 auto; }

/* 画布 .radiodot：20 圆、1.6px 描边 --chip-border；.on 填 --brand + 白点 7 */
.g-dot {
  width: 20px; height: 20px; flex: 0 0 20px; border-radius: 50%;
  border: 1.6px solid var(--border-strong);
  display: flex; align-items: center; justify-content: center;
}
.g-dot--on { border-color: var(--primary); background: var(--primary); }
.g-dot--on::after { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--on-primary); }

.g-hint { margin: 0 2px 16px; }
.g-error { margin: 0 2px 16px; color: var(--danger); }

/* 画布 .btn-solid（红）：整宽、radius 10、padding 14、16-600 */
.g-btn-danger {
  display: block; width: 100%; padding: 14px; border: 0; border-radius: 10px;
  background: var(--danger); color: var(--on-danger);
  font-size: 16px; font-weight: 600; text-align: center; cursor: pointer; font-family: inherit;
}
.g-btn-danger:disabled { opacity: .45; cursor: default; }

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

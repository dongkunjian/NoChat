<script setup lang="ts">
import NcIcon from '../components/NcIcon.vue'
// 群聊信息（画布 #group-info / #group-info-family，01 篇 S24 / S102）
// 画布口径：navbar「群聊信息」+ 右侧三点；白卡 profile-hero（群头像 66、群名 19-600、「N 位成员」13）；
// 成员格 5 列（44 头像 + 11 号名字，末尾「添加」）；四格：群公告 查看 › / 群昵称 › /
// 消息免打扰（关）/ 置顶聊天；底部整宽描边按钮「群管理」（红字红边，只有群主看得到）。
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const { t, locale } = useI18n()

const gid = computed(() => String(route.params.gid || ''))
const group = computed(() => store.groupList.find(g => g.id === gid.value) || null)
const groupName = computed(() => group.value?.name || t('group.defaultName'))
const members = computed(() => group.value?.members || [])
const memberCount = computed(() => members.value.length)

// 本机小仓库：群昵称、免打扰 / 置顶、群主。core 目前没有这几项字段（03 篇待补），
// 先按「本机设置」存 localStorage；键名在群相关几个页面里保持一致。
const NICKS_KEY = 'nochat-group-nicks'
const PREFS_KEY = 'nochat-group-prefs'
const ROLES_KEY = 'nochat-group-roles'

function readJson<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) as Record<string, T> : {}
  } catch { return {} }
}
function writeJson(key: string, g: string, value: unknown) {
  try {
    const map = readJson<unknown>(key)
    map[g] = value
    localStorage.setItem(key, JSON.stringify(map))
  } catch { /* 存不下不影响主流程 */ }
}

const prefs = reactive({ mute: false, pinned: false })
function loadPrefs() {
  const p = readJson<{ mute?: boolean; pinned?: boolean }>(PREFS_KEY)[gid.value]
  prefs.mute = !!p?.mute
  prefs.pinned = !!p?.pinned
}
function toggle(key: 'mute' | 'pinned') {
  prefs[key] = !prefs[key]
  writeJson(PREFS_KEY, gid.value, { ...prefs })
}

const myNick = computed(() => String(readJson<string>(NICKS_KEY)[gid.value] || ''))

// 群主口径：core 还没有角色字段，默认首位成员是群主（建群时就是自己），
// 转让后在 ROLES_KEY 里留了覆盖值；管理员取群主之后的前两位（画布：王悦、赵敏）。
const roles = computed(() => {
  const list = members.value
  const saved = readJson<{ owner?: string }>(ROLES_KEY)[gid.value]
  const owner = saved?.owner && list.some(m => m.pubkey === saved.owner) ? saved.owner : (list[0]?.pubkey || '')
  const admins = list.filter(m => m.pubkey !== owner).slice(0, 2).map(m => m.pubkey)
  return { owner, admins }
})
const isOwner = computed(() => !!roles.value.owner && roles.value.owner === store.myPub)

function nameOf(pub: string): string {
  if (pub === store.myPub) return '我'
  const c = store.contactList.find(x => x.pubkey === pub)
  return c?.remark || c?.profile?.displayName || t('common.unnamedFriend')
}
function avatarOf(pub: string): string {
  return store.contactList.find(x => x.pubkey === pub)?.profile?.avatar || ''
}

const menuOpen = ref(false)

function back() { router.push(`/group/${gid.value}`) }
function go(path: string) { router.push(`/group/${gid.value}/${path}`) }

onMounted(async () => {
  await store.refresh()
  loadPrefs()
})
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="back">
        <NcIcon name="arrow-left" :size="20" />
      </button>
      <span class="nc-header__title">{{ t('group.info.title') }}</span>
      <button class="nc-icon-btn g-more" aria-label="更多" @click="menuOpen = true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>
      </button>
    </header>

    <div class="nc-page__body nc-page__scroll g-body">
      <!-- 画布 .profile-hero：白卡、padding 24 18、头像 66 + 名 19-600 + 「N 位成员」13 -->
      <div class="nc-profile-hero">
        <span class="nc-avatar nc-avatar--lg g-hero__av">
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <rect width="48" height="48" fill="#e6e9ef" />
            <circle cx="16" cy="16" r="7" fill="#7aa2d8" />
            <circle cx="32" cy="16" r="7" fill="#e0a0b8" />
            <circle cx="16" cy="32" r="7" fill="#8fc08a" />
            <circle cx="32" cy="32" r="7" fill="#e8c86a" />
          </svg>
        </span>
        <div class="nc-profile-hero__meta">
          <div class="nc-profile-hero__name">{{ groupName }}</div>
          <div class="nc-profile-hero__id">{{ t('group.memberCount', { count: memberCount }) }}</div>
        </div>
      </div>

      <div class="nc-section-label">群成员</div>
      <!-- 画布 .mem-grid：5 列、gap 14 8、padding 16 10、白卡 radius 10、底部 16 -->
      <div class="g-mem-grid">
        <button
          v-for="m in members"
          :key="m.pubkey"
          class="g-mem"
          @click="m.pubkey === store.myPub ? router.push('/me') : router.push(`/contacts/${m.pubkey}`)"
        >
          <span class="nc-avatar g-mem__av">
            <img v-if="avatarOf(m.pubkey)" :src="avatarOf(m.pubkey)" :alt="nameOf(m.pubkey)" />
            <template v-else>{{ nameOf(m.pubkey).slice(0, 1) }}</template>
          </span>
          <span class="g-mem__name">{{ nameOf(m.pubkey) }}</span>
        </button>
        <button class="g-mem" @click="go('invite')">
          <span class="nc-avatar g-mem__av g-mem__av--add">
            <NcIcon name="plus" :size="20" />
          </span>
          <span class="g-mem__name">{{ t('group.info.addMember') }}</span>
        </button>
      </div>

      <div class="nc-cellgrp">
        <div class="nc-cell nc-u-cursor" role="button" tabindex="0" @click="go('notice')">
          <span class="nc-cell__label">{{ t('group.notice') }}</span>
          <span class="nc-cell__value">{{ t('common.view') }}<NcIcon name="chevron-right" :size="14" /></span>
        </div>
        <div class="nc-cell nc-u-cursor" role="button" tabindex="0" @click="go('nickname')">
          <span class="nc-cell__label">{{ t('group.myNickname') }}</span>
          <span class="nc-cell__value">{{ myNick || t('common.unset') }}<NcIcon name="chevron-right" :size="14" /></span>
        </div>
        <div class="nc-cell">
          <span class="nc-cell__label">{{ t('group.mute') }}</span>
          <button class="g-toggle" :class="{ 'g-toggle--on': prefs.mute }" role="switch" :aria-checked="prefs.mute" @click="toggle('mute')"><span></span></button>
        </div>
        <div class="nc-cell">
          <span class="nc-cell__label">{{ t('group.pinned') }}</span>
          <button class="g-toggle" :class="{ 'g-toggle--on': prefs.pinned }" role="switch" :aria-checked="prefs.pinned" @click="toggle('pinned')"><span></span></button>
        </div>
      </div>

      <!-- 画布 .btn-line：整宽、白底、--brand-deep 字、--brand-line 描边；本页按画布改红字红边 -->
      <button v-if="isOwner" class="g-btn-line" @click="go('manage')">{{ t('group.manage.title') }}</button>
    </div>

    <div v-if="menuOpen" class="nc-overlay" @click.self="menuOpen = false">
      <div class="nc-sheet">
        <div class="nc-menu">
          <button @click="menuOpen = false; go('qr')">{{ t('group.qrCode') }}</button>
          <button class="g-menu-danger" @click="menuOpen = false; go('leave')">{{ t('group.info.leave') }}</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.g-body { padding: 16px; }
.g-more { margin-left: auto; }

.g-hero__av { background: var(--bg-subtle); }
.g-hero__av svg { width: 100%; height: 100%; }

/* 画布 .mem-grid / .mem / .mav / .mn */
.g-mem-grid {
  display: grid; grid-template-columns: repeat(5, 1fr);
  gap: 14px 8px; padding: 16px 10px;
  background: var(--surface); border-radius: 12px; margin-bottom: 16px;
}
.g-mem {
  display: flex; flex-direction: column; align-items: center; gap: 5px;
  border: 0; background: transparent; padding: 0; cursor: pointer; font-family: inherit;
}
.g-mem__av { width: 44px; height: 44px; flex: 0 0 44px; border-radius: 8px; font-size: var(--font-sm); }
.g-mem__av--add { background: var(--bg-subtle); color: var(--text-secondary); }
.g-mem__name {
  font-size: 11px; color: var(--text-secondary);
  max-width: 54px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

/* 画布 .toggle：44×26、radius 13、关 --chip-border、开 --green、白圆 20 */
.g-toggle {
  width: 44px; height: 26px; flex: 0 0 44px; padding: 0;
  border: 0; border-radius: 12px; background: var(--border-strong);
  position: relative; cursor: pointer; transition: background .18s ease;
}
.g-toggle span {
  position: absolute; top: 3px; left: 3px; width: 20px; height: 20px;
  border-radius: 50%; background: var(--switch-knob); transition: left .18s ease;
}
.g-toggle--on { background: var(--success); }
.g-toggle--on span { left: 21px; }

/* 画布 .btn-line（本页红字红边）：整宽、radius 10、padding 13、15-600 */
.g-btn-line {
  width: 100%; background: var(--surface); color: var(--danger);
  border: 1px solid var(--danger); border-radius: 12px; padding: 13px;
  font-size: 15px; font-weight: 600; text-align: center; cursor: pointer; font-family: inherit;
}
.g-menu-danger { color: var(--danger); }

/* UI 接线批次3：顶栏 / 列表 / 按钮统一走设计 Token */
.nc-header { min-height: 48px; background: var(--surface); border-bottom: 1px solid var(--row-line); }
.nc-header__title { font-size: 17px; font-weight: 600; color: var(--text); }
.nc-icon-btn { min-width: 44px; min-height: 44px; color: var(--text); }
.nc-section-label { margin: 16px 0 8px; font-size: 12px; color: var(--text-secondary); }
.nc-cellgrp { border-radius: 12px; overflow: hidden; }
.nc-cell { min-height: 52px; font-size: 15px; }
.nc-cell__ico { color: var(--text-secondary); }
.nc-cell__chev { color: var(--text-tertiary); }
.nc-cell__value { color: var(--text-secondary); font-size: 13px; }
.nc-choice { display: block; width: 100%; min-height: 46px; margin-top: 8px; padding: 0 14px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-subtle); color: var(--text); font-size: 16px; font-weight: 600; text-align: center; cursor: pointer; font-family: inherit; }
.nc-choice--on { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
.nc-btn { min-height: 46px; border-radius: 8px; font-size: 16px; font-weight: 600; }
.nc-dev-lead { font-size: 20px; font-weight: 600; color: var(--text); }
.nc-hint { font-size: 13px; line-height: 1.7; color: var(--text-secondary); }
.nc-input, .nc-textarea { background: var(--bg-subtle); border: 1px solid var(--border); border-radius: 8px; min-height: 46px; }
.nc-sheet { border-radius: 12px; border: 1px solid var(--border); }

.g-mem-grid { border-radius: 12px; border: 1px solid var(--border); }
.g-mem__av { border-radius: 8px; }
.g-btn-line { border-radius: 8px; min-height: 46px; }
</style>

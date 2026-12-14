<script setup lang="ts">
import NcIcon from '../components/NcIcon.vue'
import NcEmptyState from '../components/NcEmptyState.vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { entriesToRecord } from '../core/capabilities'
import type { Contact, FriendRequest } from '../core/types'
import type { Intro } from '../core/intro'
import { useI18n } from '../i18n/composables/useI18n'

const store = useAppStore()
const router = useRouter()
const route = useRoute()
const { t } = useI18n()
const toast = ref('')
const busyPub = ref('')
const mutuals = ref<Record<string, Contact[]>>({})
function tabFromQuery(value: unknown): 'requests' | 'intros' {
  return value === 'intro' || value === 'intros' ? 'intros' : 'requests'
}
const tab = ref<'requests' | 'intros'>(tabFromQuery(route.query.tab))
const readIntroIds = computed(() => store.introsRead || [])
const confirmClear = ref(false)

const list = computed(() => [...store.requests].sort((a, b) => b.ts - a.ts))
const introList = computed(() => [...store.intros].sort((a, b) => b.ts - a.ts))
const requestsTabLabel = computed(() => list.value.length
  ? `${t('requests.tab.requests')} ${list.value.length}`
  : t('requests.tab.requests'))
const introsTabLabel = computed(() => introList.value.length
  ? `${t('intro.tab')} ${introList.value.length}`
  : t('intro.tab'))

function displayName(c: Contact): string {
  return c.profile?.displayName || c.remark || c.pubkey
}

function friendsLine(cs: Contact[]): string {
  const names = cs.slice(0, 3).map(displayName).join('、')
  return t('mutual.friendsLine', { n: cs.length, names, more: cs.length > 3 ? t('mutual.more') : '' })
}

async function loadMutuals() {
  const pubs = list.value.map(r => r.pub)
  const entries = await Promise.all(pubs.map(async pub => {
    try { return [pub, await store.mutualOf(pub)] as const }
    catch { return [pub, [] as Contact[]] as const }
  }))
  mutuals.value = entriesToRecord(entries)
}

watch(() => list.value.map(r => r.pub).join(','), () => { void loadMutuals() }, { immediate: true })

function openMutual(pub: string) {
  router.push({ path: `/mutual/${pub}`, query: { from: 'requests' } })
}

onMounted(() => { void selectTab(tab.value) })
watch(() => route.query.tab, value => {
  const next = tabFromQuery(value)
  if (next !== tab.value) void selectTab(next)
})

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}

function nameOf(r: FriendRequest): string { return r.card?.displayName || t('common.unnamedFriend') }
function introName(i: Intro): string { return i.by.displayName || t('common.unnamedFriend') }
function introTarget(i: Intro): string { return i.target.displayName || t('common.unnamedFriend') }
function introLine(i: Intro): string { return t('intro.cardLine', { by: introName(i), target: introTarget(i) }) }
function timeOf(ts: number): string {
  const d = new Date(ts)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

function isFriend(i: Intro): boolean { return store.contactList.some(c => c.pubkey === i.target.pubkey) }
async function openIntro(i: Intro) {
  if (isFriend(i)) { router.push('/chat/' + i.target.pubkey); return }
  await store.markIntroRead(i.id)
  router.push('/intro/' + i.id)
}
async function selectTab(next: 'requests' | 'intros') {
  tab.value = next
  if (next === 'requests') await store.markRequestsSeen?.()
  else await store.markIntrosSeen?.()
}

async function clearAllIntros() {
  confirmClear.value = false
  try { await store.clearIntros(); flash(t('intro.cleared')) }
  catch { flash(t('intro.clearFail')) }
}

async function accept(r: FriendRequest) {
  if (busyPub.value) return
  busyPub.value = r.pub
  try {
    const ok = await store.acceptRequest(r.pub)
    await store.refresh()
    flash(ok ? t('requests.accepted') : t('requests.acceptFail'))
  } catch { flash(t('requests.acceptFail')) }
  finally { busyPub.value = '' }
}

async function ignore(r: FriendRequest) {
  if (busyPub.value) return
  busyPub.value = r.pub
  try {
    await store.ignoreRequest(r.pub)
    await store.refresh()
    flash(t('requests.ignored'))
  } catch { flash(t('requests.ignoreFail')) }
  finally { busyPub.value = '' }
}
</script>

<template>
  <section class="nc-page nc-page--list nc-requests">
    <header class="nc-header">
      <button class="nc-icon-btn" :aria-label="t('aria.back')" @click="router.back()">
        <NcIcon name="arrow-left" :size="24" />
      </button>
      <span class="nc-header__title">{{ t('contacts.newFriends') }}</span>
      <button
        v-if="tab === 'intros' && introList.length"
        class="nc-header__act"
        type="button"
        @click="confirmClear = true"
      >{{ t('intro.clear') }}</button>
    </header>

    <div class="nc-tabs">
      <button
        type="button"
        class="nc-tabs__item"
        :class="{ 'is-on': tab === 'requests' }"
        @click="selectTab('requests')"
      >{{ requestsTabLabel }}</button>
      <button
        type="button"
        class="nc-tabs__item"
        :class="{ 'is-on': tab === 'intros' }"
        @click="selectTab('intros')"
      >{{ introsTabLabel }}</button>
    </div>

    <div class="nc-page__body nc-page__scroll">
      <template v-if="tab === 'requests'">
        <NcEmptyState
          v-if="!list.length"
          icon="user-plus"
          :title="t('requests.empty.title')"
          :description="t('requests.empty.desc')"
          :action-label="t('requests.add')"
          @action="router.push('/add-friend/no')"
        />

        <template v-else>
          <div v-for="r in list" :key="r.pub" class="nc-request-card">
            <span class="nc-avatar nc-avatar--req">
              <img v-if="r.card?.avatar" :src="r.card.avatar" :alt="nameOf(r)" />
              <template v-else>{{ nameOf(r).slice(0, 1) }}</template>
            </span>
            <div class="nc-request-card__body">
              <div class="nc-request-card__name">{{ nameOf(r) }}</div>
              <div class="nc-request-card__meta">
                {{ r.greeting ? t('requests.greeting', { greeting: r.greeting }) : t('requests.wants') }}
              </div>
              <!-- 画布 .req-item 只有一行留言；这里多一行签名，是 P1-2「展示完整资料」的验收要求 -->
              <div v-if="r.card?.bio" class="nc-request-card__bio">{{ r.card.bio }}</div>
              <button
                v-if="mutuals[r.pub]?.length"
                type="button"
                class="nc-mutual-strip"
                @click="openMutual(r.pub)"
              >
                <NcIcon name="users" :size="14" />
                <span class="nc-mutual-strip__text">{{ friendsLine(mutuals[r.pub]) }}</span>
                <NcIcon name="chevron-right" :size="14" />
              </button>
            </div>
            <div class="nc-request-card__actions">
              <button class="nc-btn nc-btn--ghost nc-btn--sm" :disabled="!!busyPub" @click="ignore(r)">{{ t('friend.ignore') }}</button>
              <button class="nc-btn nc-btn--primary nc-btn--sm" :disabled="!!busyPub" @click="accept(r)">{{ t('friend.accept') }}</button>
            </div>
          </div>
        </template>
      </template>

      <template v-else>
        <NcEmptyState
          v-if="!introList.length"
          icon="users"
          :title="t('intro.empty')"
        />
        <div v-else class="nc-intro-list">
          <button v-for="i in introList" :key="i.id" type="button" class="nc-intro-item" @click="openIntro(i)">
            <span class="nc-avatar nc-avatar--req">
              <img v-if="i.by.avatar" :src="i.by.avatar" :alt="introName(i)" />
              <template v-else>{{ introName(i).slice(0, 1) }}</template>
            </span>
            <span v-if="!readIntroIds.includes(i.id)" class="nc-intro-item__dot"></span>
            <span class="nc-intro-item__body">
              <span class="nc-intro-item__line">{{ introLine(i) }}</span>
              <span v-if="isFriend(i)" class="nc-intro-item__note">{{ t('intro.alreadyFriends') }}</span>
              <span v-else-if="i.note" class="nc-intro-item__note">{{ i.note }}</span>
            </span>
            <span class="nc-intro-item__time">{{ timeOf(i.ts) }}</span>
          </button>
        </div>
      </template>
    </div>

    <div v-if="confirmClear" class="nc-modal-scrim" @click.self="confirmClear = false">
      <div class="nc-modal">
        <p class="nc-modal__text">{{ t('intro.clearConfirm') }}</p>
        <div class="nc-modal__actions">
          <button class="nc-btn nc-btn--ghost" @click="confirmClear = false">{{ t('common.cancel') }}</button>
          <button class="nc-btn nc-btn--primary" @click="clearAllIntros">{{ t('common.confirm') }}</button>
        </div>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<style scoped>
/* 批次2视觉接线 */

.nc-request-card { border: 1px solid var(--border); border-radius: 12px; }
.nc-header__act { border: 0; background: transparent; color: var(--primary); font-size: var(--font-sm); cursor: pointer; }

.nc-mutual-strip {
  display: flex; align-items: center; gap: var(--space-1);
  width: 100%; min-height: 28px; margin-top: var(--space-2); padding: 4px 8px;
  border: 0; border-radius: var(--radius-sm);
  background: var(--surface-tint); color: var(--text-secondary);
  font-size: var(--font-xs); text-align: left; cursor: pointer;
}
.nc-mutual-strip__text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.nc-tabs { display: flex; flex: none; gap: var(--space-5); padding: 0 var(--space-4); border-bottom: 1px solid var(--row-line); background: var(--surface); }
.nc-tabs__item { display: inline-flex; align-items: center; gap: 4px; height: 40px; padding: 0; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--text-secondary); font-size: var(--font-sm); cursor: pointer; }
.nc-tabs__item.is-on { border-bottom-color: var(--primary); color: var(--text); font-weight: 600; }
.nc-tabs__n { min-width: 16px; padding: 0 4px; border-radius: 8px; background: var(--surface-tint); color: var(--text-tertiary); font-size: var(--font-xs); line-height: 16px; text-align: center; }

.nc-intro-list { border: 1px solid var(--row-line); border-radius: var(--radius-sm); overflow: hidden; }
.nc-intro-item { display: flex; align-items: center; gap: var(--space-3); width: 100%; min-height: 64px; padding: var(--space-3); border: 0; border-bottom: 1px solid var(--row-line); background: var(--surface); text-align: left; cursor: pointer; }
.nc-intro-item:last-child { border-bottom: 0; }
.nc-intro-item__body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.nc-intro-item__dot { width: 6px; height: 6px; flex: none; border-radius: 50%; background: var(--primary); }
.nc-intro-item__line { color: var(--text); font-size: var(--font-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nc-intro-item__note { color: var(--text-tertiary); font-size: var(--font-xs); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nc-intro-item__time { flex: none; color: var(--text-tertiary); font-size: var(--font-xs); }
</style>

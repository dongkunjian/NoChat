<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { getProfile } from '../core/db'

const store = useAppStore()
const router = useRouter()
const displayName = ref('')
const realName = ref('')
const bio = ref('')
const avatar = ref('')
const busy = ref(false)
const toast = ref('')

function flash(msg: string) { toast.value = msg; setTimeout(() => (toast.value = ''), 2500) }

function onAvatar(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const r = new FileReader()
  r.onload = () => (avatar.value = String(r.result))
  r.readAsDataURL(file)
}

async function save() {
  busy.value = true
  try {
    await store.updateProfile({
      displayName: displayName.value.trim(),
      realName: realName.value.trim(),
      bio: bio.value.trim(),
      avatar: avatar.value
    })
    flash('资料已保存')
    setTimeout(() => router.back(), 600)
  } catch { flash('保存失败，请重试') }
  finally { busy.value = false }
}

onMounted(async () => {
  try {
    const p = await getProfile(store.myPub)
    if (p) {
      displayName.value = p.displayName || ''
      realName.value = p.realName || ''
      bio.value = p.bio || ''
      avatar.value = p.avatar || ''
    }
  } catch { /* 首次编辑无资料 */ }
})
</script>

<template>
  <section class="nc-page nc-page--list">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">编辑资料</span>
      <button class="nc-btn nc-btn--primary nc-btn--sm" :disabled="busy" style="margin-left:8px" @click="save">{{ busy ? '保存中' : '保存' }}</button>
    </header>

    <div class="nc-page__body nc-page__scroll" style="padding:16px">
      <div class="nc-card">
        <div style="display:flex;align-items:center;gap:16px;margin-bottom:20px">
          <span class="nc-avatar nc-avatar--lg">
            <img v-if="avatar" :src="avatar" alt="头像" />
            <template v-else>{{ (displayName || '我').slice(0, 1) }}</template>
          </span>
          <label class="nc-btn nc-btn--secondary nc-btn--sm" style="cursor:pointer">
            选择头像
            <input type="file" accept="image/*" style="display:none" @change="onAvatar" />
          </label>
        </div>

        <div class="nc-field">
          <label class="nc-label">昵称（可留空）</label>
          <input v-model="displayName" class="nc-input" placeholder="别人看到的名字" />
        </div>
        <div class="nc-field">
          <label class="nc-label">真名（可留空）</label>
          <input v-model="realName" class="nc-input" placeholder="选填" />
        </div>
        <div class="nc-field">
          <label class="nc-label">签名（可留空）</label>
          <input v-model="bio" class="nc-input" placeholder="一句话介绍自己" />
        </div>
        <div class="nc-hint">资料会签名防篡改，好友备注只存在你自己手机上。</div>
      </div>
    </div>
    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

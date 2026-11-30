<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { listRelays, putRelay } from '../core/db'
import { checkUpdate, VERSION, type UpdateInfo } from '../core/update'
import type { RelayConfig } from '../core/types'

const store = useAppStore()
const router = useRouter()
const relays = ref<RelayConfig[]>([])
const newRelay = ref('')
const relaysOpen = ref(false)
const checking = ref(false)
const updateInfo = ref<UpdateInfo | null>(null)
const toast = ref('')
const aboutOpen = ref(false)
const recoveryInfoOpen = ref(false)

function flash(msg: string) { toast.value = msg; setTimeout(() => (toast.value = ''), 2500) }

async function loadRelays() {
  relays.value = await listRelays()
}

async function addRelay() {
  const url = newRelay.value.trim()
  if (!/^wss?:\/\/\S+$/.test(url)) { flash('请输入有效的 wss 地址'); return }
  await putRelay({ url, enabled: true })
  newRelay.value = ''
  await loadRelays()
  store.configureRelay()
  flash('中继已添加')
}

async function toggleRelay(r: RelayConfig) {
  await putRelay({ ...r, enabled: !r.enabled })
  await loadRelays()
  store.configureRelay()
}

async function doCheck() {
  checking.value = true
  updateInfo.value = await checkUpdate()
  checking.value = false
  if (!updateInfo.value) flash('暂时无法检查更新，请稍后重试')
}

onMounted(loadRelays)
</script>

<template>
  <section class="nc-page nc-page--list">
    <header class="nc-header nc-header--center"><span class="nc-header__title">我</span></header>

    <div class="nc-page__body nc-page__scroll">
      <div class="nc-card" style="display:flex;align-items:center;gap:16px;margin:12px 16px;cursor:pointer"
        @click="router.push('/profile/edit')">
        <span class="nc-avatar nc-avatar--lg">我</span>
        <div style="flex:1;min-width:0">
          <div style="font-size:18px;font-weight:700">{{ store.myPub.slice(0, 8) }}</div>
          <div class="nc-hint" style="margin:0">点此编辑我的资料</div>
        </div>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-secondary)" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
      </div>

      <ul class="nc-list">
        <li class="nc-list-item" @click="recoveryInfoOpen = true">
          <div class="nc-list-item__body"><div class="nc-list-item__title">恢复码说明</div></div>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </li>
        <li class="nc-list-item" @click="relaysOpen = !relaysOpen">
          <div class="nc-list-item__body"><div class="nc-list-item__title">中继设置</div></div>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg>
        </li>
        <li class="nc-list-item" @click="doCheck">
          <div class="nc-list-item__body"><div class="nc-list-item__title">检查升级</div></div>
          <span class="nc-list-item__aside">{{ checking ? '检查中…' : '' }}</span>
        </li>
        <li class="nc-list-item" @click="aboutOpen = true">
          <div class="nc-list-item__body"><div class="nc-list-item__title">关于</div></div>
          <span class="nc-list-item__aside">v{{ VERSION }}</span>
        </li>
      </ul>

      <!-- 升级提示 -->
      <div v-if="updateInfo" class="nc-card" style="margin:12px 16px">
        <template v-if="updateInfo.hasUpdate">
          <div style="font-weight:700;color:var(--primary)">发现新版本 v{{ updateInfo.latest }}</div>
          <p class="nc-hint">当前 v{{ updateInfo.current }}。是否升级由你决定，系统不会自动安装。</p>
          <a :href="updateInfo.url" target="_blank" rel="noopener">查看新版本说明 →</a>
        </template>
        <template v-else>
          <div style="color:var(--success)">已是最新版本（v{{ updateInfo.current }}）</div>
        </template>
      </div>

      <!-- 中继设置展开 -->
      <div v-if="relaysOpen" style="margin:0 16px 16px">
        <div class="nc-card">
          <div style="font-weight:700;margin-bottom:8px">默认中继</div>
          <div v-for="r in relays" :key="r.url" style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border)">
            <span style="flex:1;min-width:0;font-size:14px;word-break:break-all">{{ r.url }}</span>
            <button class="nc-btn nc-btn--sm" :class="r.enabled ? 'nc-btn--secondary' : 'nc-btn--ghost'" @click="toggleRelay(r)">
              {{ r.enabled ? '已启用' : '已停用' }}
            </button>
          </div>
          <div class="nc-field" style="margin-top:16px;margin-bottom:0">
            <label class="nc-label">添加自定义中继（wss 地址）</label>
            <input v-model="newRelay" class="nc-input" placeholder="wss://example.com" />
            <button class="nc-btn nc-btn--secondary nc-btn--block" style="margin-top:8px" @click="addRelay">添加</button>
          </div>
        </div>
      </div>
    </div>

    <!-- 恢复码规则说明（不提供再次查看按钮） -->
    <div v-if="recoveryInfoOpen" class="nc-overlay" @click.self="recoveryInfoOpen = false">
      <div class="nc-sheet">
        <div class="nc-sheet__title">恢复码说明</div>
        <div class="nc-warning-box">
          恢复码只在首次生成时展示一次，之后无法再次查看。请牢记你已抄写保存的那组恢复码。
        </div>
        <p class="nc-hint">恢复身份时，恢复码<strong>只还原身份和通讯录</strong>，<strong>不恢复聊天记录</strong>。聊天记录只存在于当时那台设备上。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block" style="margin-top:8px" @click="recoveryInfoOpen = false">知道了</button>
      </div>
    </div>

    <!-- 关于 -->
    <div v-if="aboutOpen" class="nc-overlay" @click.self="aboutOpen = false">
      <div class="nc-sheet" style="text-align:center">
        <div style="font-size:24px;font-weight:800;color:var(--primary)">NoChat 无聊</div>
        <p class="nc-hint">版本 {{ VERSION }}</p>
        <p class="nc-hint">只和自己认识的人自由聊天。<br/>没人能审你、管你、拿走你的关系。</p>
        <button class="nc-btn nc-btn--primary nc-btn--block" style="margin-top:8px" @click="aboutOpen = false">关闭</button>
      </div>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

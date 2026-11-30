<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { makeDynamicCode } from '../core/friend'
import { inviteUrl, APP_ORIGIN } from '../core/config'
import QRCode from 'qrcode'

const store = useAppStore()
const router = useRouter()
const tab = ref<'face' | 'remote'>('face')
const myName = ref('')
const myCardJson = ref('')
const qrDataUrl = ref('')
const siteQrDataUrl = ref('')
const pasteCard = ref('')
const remark = ref('')
const toast = ref('')
const busy = ref(false)
const dynamicCode = ref(makeDynamicCode())
const imageFile = ref<File | null>(null)

function flash(msg: string) { toast.value = msg; setTimeout(() => (toast.value = ''), 2500) }
function copy(text: string, okMsg: string) {
  navigator.clipboard.writeText(text).then(() => flash(okMsg)).catch(() => flash('复制没成功，请手动复制'))
}

async function loadCard() {
  try {
    const card = JSON.stringify(await store.myCard(myName.value || '我'))
    myCardJson.value = card
    // 一扫直达并自动加好友：链接里带上名片码
    qrDataUrl.value = await QRCode.toDataURL(inviteUrl(card), { width: 320, margin: 2, color: { dark: '#2E3A8C', light: '#FFFFFF' } })
    // 纯网址码：朋友用手机相机一扫就进站，不用手打网址
    siteQrDataUrl.value = await QRCode.toDataURL(APP_ORIGIN, { width: 320, margin: 2, color: { dark: '#2E3A8C', light: '#FFFFFF' } })
  } catch { flash('名片没做好，请重试') }
}

async function add() {
  if (!pasteCard.value.trim()) { flash('请先粘贴对方名片码'); return }
  busy.value = true
  try {
    await store.addFriend(pasteCard.value.trim(), remark.value.trim())
    flash('加上啦')
    setTimeout(() => router.push('/contacts'), 600)
  } catch {
    flash('这张名片码看不懂，请核对后再试')
  } finally { busy.value = false }
}

function refreshCode() { dynamicCode.value = makeDynamicCode() }

onMounted(loadCard)
</script>

<template>
  <section class="nc-page nc-page--list">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">加好友</span>
    </header>

    <div class="nc-tabs">
      <button class="nc-tabs__item" :class="{ 'nc-tabs__item--active': tab === 'face' }" @click="tab = 'face'">面对面扫码</button>
      <button class="nc-tabs__item" :class="{ 'nc-tabs__item--active': tab === 'remote' }" @click="tab = 'remote'">远程念码</button>
    </div>

    <div class="nc-page__body nc-page__scroll nc-u-p-4">
      <!-- 面对面 -->
      <template v-if="tab === 'face'">
        <div class="nc-card nc-u-center nc-u-mb-4">
          <div class="nc-card__title">先把 NoChat 装到手边</div>
          <p class="nc-hint nc-u-hint-flush nc-u-mb-3">还没用过 NoChat 的朋友，用手机相机扫这个码，就能直接进站，不用手打网址。</p>
          <div class="nc-qr">
            <img v-if="siteQrDataUrl" :src="siteQrDataUrl" alt="NoChat 网站二维码" />
          </div>
          <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-4" @click="copy(APP_ORIGIN, '网址已复制')">复制网址</button>
        </div>

        <div class="nc-card nc-u-center">
          <div class="nc-card__title">再扫这个，直接加我</div>
          <p class="nc-hint nc-u-hint-flush nc-u-mb-3">朋友扫这个码就能打开 NoChat，并自动把你放进通讯录。第一次用会先生成他自己的身份。</p>
          <input v-model="myName" class="nc-input" placeholder="显示给对方的昵称（可留空）" @change="loadCard" @keyup.enter="loadCard" />
          <div class="nc-qr nc-u-mt-4">
            <img v-if="qrDataUrl" :src="qrDataUrl" alt="加好友二维码" />
          </div>
          <div class="nc-btn-stack">
            <button class="nc-btn nc-btn--secondary nc-btn--block" @click="copy(inviteUrl(myCardJson), '邀请链接已复制')">复制邀请链接</button>
            <button class="nc-btn nc-btn--primary nc-btn--block" @click="copy(myCardJson, '名片码已复制，发给朋友就好')">复制名片码</button>
          </div>
        </div>

        <div class="nc-card nc-u-mt-4">
          <div class="nc-card__title">加对方为好友</div>
          <p class="nc-hint nc-u-hint-flush nc-u-mb-3">选择对方发来的二维码图片（请当面确认来源），或粘贴对方名片码。</p>
          <input type="file" accept="image/*" @change="imageFile = ($event.target as HTMLInputElement).files?.[0] || null" />
          <p v-if="imageFile" class="nc-u-file">已选图片：{{ imageFile.name }}。图片内容请当面核对，真正添加请粘贴对方名片码。</p>
          <div class="nc-field nc-u-mt-3">
            <label class="nc-label">对方名片码</label>
            <textarea v-model="pasteCard" class="nc-textarea" placeholder="粘贴对方发来的名片码"></textarea>
          </div>
          <div class="nc-field">
            <label class="nc-label">备注（只存在你自己手机上，可留空）</label>
            <input v-model="remark" class="nc-input" placeholder="例如：小张" />
          </div>
          <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="busy" @click="add">{{ busy ? '正在添加…' : '添加好友' }}</button>
        </div>
      </template>

      <!-- 远程念码 -->
      <template v-else>
        <div class="nc-card">
          <div class="nc-card__title">打电话，念给朋友听</div>
          <p class="nc-hint nc-u-hint-flush nc-u-mb-3">见不到面时，通个电话：先念你这组 12 个恢复词，再当场核对下面的 6 位动态码。听见声音，才敢确认是你本人。</p>
          <div class="nc-u-code-label">本次动态码</div>
          <div class="nc-u-code">{{ dynamicCode }}</div>
          <button class="nc-btn nc-btn--sm nc-btn--ghost" @click="refreshCode">换一个</button>
          <div class="nc-warning-box nc-u-mt-4">动态码只在当场有效。别把恢复码发到微信或任何群聊。</div>
        </div>
        <div class="nc-card nc-u-mt-4">
          <div class="nc-card__title">完成添加</div>
          <p class="nc-hint nc-u-hint-flush nc-u-mb-3">对方念回他的名片码后，粘贴到下面就好。</p>
          <div class="nc-field">
            <label class="nc-label">对方名片码</label>
            <textarea v-model="pasteCard" class="nc-textarea" placeholder="粘贴对方名片码"></textarea>
          </div>
          <div class="nc-field">
            <label class="nc-label">备注（只存在你自己手机上，可留空）</label>
            <input v-model="remark" class="nc-input" placeholder="例如：老李" />
          </div>
          <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="busy" @click="add">{{ busy ? '正在添加…' : '添加好友' }}</button>
        </div>
      </template>
    </div>
    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

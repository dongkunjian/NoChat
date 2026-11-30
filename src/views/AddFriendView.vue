<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { makeDynamicCode } from '../core/friend'
import { inviteUrl, APP_ORIGIN } from '../core/config'
import QRCode from 'qrcode'

const store = useAppStore()
const router = useRouter()
const step = ref(1)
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

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}
function copy(text: string, okMsg: string) {
  navigator.clipboard.writeText(text).then(() => flash(okMsg)).catch(() => flash('复制没成功，请手动复制'))
}

async function loadCard() {
  try {
    const card = JSON.stringify(await store.myCard(myName.value || '我'))
    myCardJson.value = card
    qrDataUrl.value = await QRCode.toDataURL(inviteUrl(card), {
      width: 320, margin: 2, color: { dark: '#2E3A8C', light: '#FFFFFF' }
    })
    siteQrDataUrl.value = await QRCode.toDataURL(APP_ORIGIN, {
      width: 320, margin: 2, color: { dark: '#2E3A8C', light: '#FFFFFF' }
    })
  } catch { flash('名片没做好，请重试') }
}

async function add() {
  if (!pasteCard.value.trim()) { flash('请先粘贴对方名片码'); return }
  busy.value = true
  try {
    await store.addFriend(pasteCard.value.trim(), remark.value.trim())
    flash('加上啦')
    setTimeout(() => router.push('/contacts'), 800)
  } catch {
    flash('这张名片码看不懂，请核对后再试')
  } finally { busy.value = false }
}

function refreshCode() { dynamicCode.value = makeDynamicCode() }

onMounted(loadCard)
</script>

<template>
  <section class="nc-page nc-page--list nc-page--add-friend">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">加好友</span>
    </header>

    <!-- 三步指示：一次只做一件事 -->
    <div class="nc-steps">
      <div class="nc-step" :class="{ 'nc-step--active': step === 1, 'nc-step--done': step > 1 }">
        <span class="nc-step__dot">{{ step > 1 ? '✓' : '1' }}</span><span>让朋友装上</span>
      </div>
      <div class="nc-step__bar" :class="{ 'nc-step__bar--done': step > 1 }"></div>
      <div class="nc-step" :class="{ 'nc-step--active': step === 2, 'nc-step--done': step > 2 }">
        <span class="nc-step__dot">{{ step > 2 ? '✓' : '2' }}</span><span>让朋友加你</span>
      </div>
      <div class="nc-step__bar" :class="{ 'nc-step__bar--done': step > 2 }"></div>
      <div class="nc-step" :class="{ 'nc-step--active': step === 3 }">
        <span class="nc-step__dot">3</span><span>加朋友</span>
      </div>
    </div>

    <div class="nc-page__body nc-page__scroll nc-u-p-4">
      <!-- 步骤 1 -->
      <template v-if="step === 1">
        <div class="nc-card nc-u-center">
          <div class="nc-card__title">让朋友装上 NoChat</div>
          <p class="nc-hint nc-u-hint-flush nc-u-mb-3">还没用过的朋友，用手机相机扫这个码就能进站，不用手打网址。</p>
          <div class="nc-qr">
            <img v-if="siteQrDataUrl" :src="siteQrDataUrl" alt="NoChat 网站二维码" />
          </div>
          <button class="nc-btn nc-btn--secondary nc-btn--block nc-u-mt-4" @click="copy(APP_ORIGIN, '网址已复制')">复制网址</button>
        </div>
        <div class="nc-step-actions nc-u-mt-4">
          <button class="nc-btn nc-btn--primary nc-btn--block" @click="step = 2">下一步：让朋友加你</button>
        </div>
      </template>

      <!-- 步骤 2 -->
      <template v-else-if="step === 2">
        <div class="nc-card nc-u-center">
          <div class="nc-card__title">让朋友加你</div>
          <p class="nc-hint nc-u-hint-flush nc-u-mb-3">填好显示给对方的名字，让朋友扫这张码或打开邀请链接。<strong>他那边就有你了；你还要把他发来的名片码贴到步骤 3，两边都在通讯录里才能聊天。</strong></p>
          <input v-model="myName" class="nc-input" placeholder="显示给对方的昵称（可留空）" @change="loadCard" @keyup.enter="loadCard" />
          <div class="nc-qr nc-u-mt-4">
            <img v-if="qrDataUrl" :src="qrDataUrl" alt="加我二维码" />
          </div>
          <div class="nc-btn-stack">
            <button class="nc-btn nc-btn--secondary nc-btn--block" @click="copy(inviteUrl(myCardJson), '邀请链接已复制')">复制邀请链接</button>
            <button class="nc-btn nc-btn--ghost nc-btn--block" @click="copy(myCardJson, '名片码已复制，发给朋友就好')">复制名片码</button>
          </div>
        </div>
        <div class="nc-step-actions nc-u-mt-4">
          <button class="nc-btn nc-btn--ghost" @click="step = 1">上一步</button>
          <button class="nc-btn nc-btn--primary" @click="step = 3">下一步：加朋友</button>
        </div>
      </template>

      <!-- 步骤 3 -->
      <template v-else>
        <div class="nc-card">
          <div class="nc-card__title">加朋友（互加的另一半）</div>
          <p class="nc-hint nc-u-hint-flush nc-u-mb-3">朋友那边已经有你了；把他的名片码贴进来，你这边才会有他。两边都在通讯录里，才能聊天。</p>
          <div class="nc-warning-box nc-u-mb-4">
            <strong>恢复词任何时候都不要告诉别人。</strong>
            远程只念下面这 6 位动态码做当面核对；名片通过任何渠道发来，粘贴到下面就好。
          </div>
          <div class="nc-u-code-label">当面核对用的动态码</div>
          <div class="nc-u-code">{{ dynamicCode }}</div>
          <button class="nc-btn nc-btn--sm nc-btn--ghost" @click="refreshCode">换一个</button>
          <p class="nc-hint">见不到面时，通个电话只念这 6 位码，确认是本人。</p>

          <div class="nc-field nc-u-mt-4">
            <label class="nc-label">名片图片（可选，图片内容请当面核对）</label>
            <label class="nc-btn nc-btn--secondary nc-btn--block nc-u-cursor">
              从相册选图片
              <input type="file" accept="image/*" class="nc-u-hidden"
                @change="imageFile = ($event.target as HTMLInputElement).files?.[0] || null" />
            </label>
            <p v-if="imageFile" class="nc-u-file">已选：{{ imageFile.name }}。真正添加请粘贴对方名片码。</p>
          </div>
          <div class="nc-field">
            <label class="nc-label">对方名片码</label>
            <textarea v-model="pasteCard" class="nc-textarea" placeholder="粘贴对方发来的名片码"></textarea>
          </div>
          <div class="nc-field">
            <label class="nc-label">备注（只存在你自己手机上，可留空）</label>
            <input v-model="remark" class="nc-input" placeholder="例如：小张" />
          </div>
          <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="busy" @click="add">
            {{ busy ? '正在添加…' : '添加好友' }}
          </button>
        </div>
        <div class="nc-step-actions nc-u-mt-4">
          <button class="nc-btn nc-btn--ghost" @click="step = 2">上一步</button>
        </div>
      </template>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

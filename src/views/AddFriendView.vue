<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { makeDynamicCode } from '../core/friend'

const store = useAppStore()
const router = useRouter()
const tab = ref<'face' | 'remote'>('face')
const myName = ref('')
const myCardJson = ref('')
const pasteCard = ref('')
const remark = ref('')
const toast = ref('')
const busy = ref(false)
const dynamicCode = ref(makeDynamicCode())
const imageFile = ref<File | null>(null)

function flash(msg: string) { toast.value = msg; setTimeout(() => (toast.value = ''), 2500) }
function copy(text: string, okMsg: string) {
  navigator.clipboard.writeText(text).then(() => flash(okMsg)).catch(() => flash('复制失败，请手动复制'))
}

// 装饰性方块图案：真实交换走「复制名片码」，二维码图仅示意
const qrCells = computed(() => {
  const cells: boolean[] = []
  const size = 21
  const finder = (r: number, c: number) => {
    const inBox = (br: number, bc: number) => r >= br && r < br + 7 && c >= bc && c < bc + 7
    if (inBox(0, 0) || inBox(0, 14) || inBox(14, 0)) {
      const rr = r < 7 ? r : r - 14, cc = c < 7 ? c : c - 14
      return rr === 0 || rr === 6 || cc === 0 || cc === 6 || (rr >= 2 && rr <= 4 && cc >= 2 && cc <= 4)
    }
    return null
  }
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    const f = finder(r, c)
    cells.push(f !== null ? f : ((r * 7 + c * 13 + r * c) % 5 < 2))
  }
  return cells
})

async function loadCard() {
  try {
    myCardJson.value = JSON.stringify(await store.myCard(myName.value || '我'))
  } catch { flash('名片生成失败') }
}

async function add() {
  if (!pasteCard.value.trim()) { flash('请粘贴对方名片码'); return }
  busy.value = true
  try {
    await store.addFriend(pasteCard.value.trim(), remark.value.trim())
    flash('添加成功')
    setTimeout(() => router.push('/contacts'), 600)
  } catch {
    flash('名片码无效或已损坏，请核对后重试')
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

    <div style="display:flex;border-bottom:1px solid var(--border);flex:none">
      <button style="flex:1;min-height:44px;border:0;background:transparent;font-weight:600"
        :style="tab==='face' ? 'color:var(--primary);box-shadow:inset 0 -2px 0 var(--primary)' : 'color:var(--text-secondary)'"
        @click="tab='face'">面对面扫码</button>
      <button style="flex:1;min-height:44px;border:0;background:transparent;font-weight:600"
        :style="tab==='remote' ? 'color:var(--primary);box-shadow:inset 0 -2px 0 var(--primary)' : 'color:var(--text-secondary)'"
        @click="tab='remote'">远程口令</button>
    </div>

    <div class="nc-page__body nc-page__scroll" style="padding:16px">
      <!-- 面对面 -->
      <template v-if="tab==='face'">
        <div class="nc-card" style="text-align:center">
          <div style="font-weight:700;margin-bottom:4px">出示我的二维码</div>
          <p class="nc-hint" style="margin:0 0 12px">让朋友当面扫你的码；下方「复制名片码」是真正可用的交换方式。</p>
          <input v-model="myName" class="nc-input" placeholder="显示给对方的昵称（可留空）" @change="loadCard" @keyup.enter="loadCard" />
          <div class="nc-qr" style="margin-top:16px">
            <svg viewBox="0 0 21 21" shape-rendering="crispEdges" aria-label="二维码示意图">
              <rect width="21" height="21" fill="#fff" />
              <rect v-for="(on, i) in qrCells" :key="i" :x="i % 21" :y="Math.floor(i / 21)" width="1" height="1" :fill="on ? '#1C1F2A' : '#fff'" />
            </svg>
          </div>
          <button class="nc-btn nc-btn--primary nc-btn--block" style="margin-top:16px" @click="copy(myCardJson, '名片码已复制，发给朋友即可')">复制名片码</button>
        </div>

        <div class="nc-card" style="margin-top:16px">
          <div style="font-weight:700;margin-bottom:4px">扫描对方二维码 / 粘贴名片码</div>
          <p class="nc-hint">选择对方发来的二维码图片（请当面确认来源），或直接粘贴对方名片码。</p>
          <input type="file" accept="image/*" @change="imageFile = ($event.target as HTMLInputElement).files?.[0] || null" />
          <p v-if="imageFile" class="nc-hint">已选择图片：{{ imageFile.name }}。图片内容请当面核对，真实添加请粘贴对方名片码。</p>
          <div class="nc-field" style="margin-top:12px">
            <label class="nc-label">对方名片码</label>
            <textarea v-model="pasteCard" class="nc-textarea" placeholder="粘贴对方发来的名片码 JSON"></textarea>
          </div>
          <div class="nc-field">
            <label class="nc-label">备注（只存在你自己手机上，可留空）</label>
            <input v-model="remark" class="nc-input" placeholder="例如：小张" />
          </div>
          <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="busy" @click="add">{{ busy ? '添加中…' : '添加好友' }}</button>
        </div>
      </template>

      <!-- 远程口令 -->
      <template v-else>
        <div class="nc-card">
          <div style="font-weight:700;margin-bottom:4px">远程口令核对</div>
          <p class="nc-hint">打电话或当面念给你的朋友听：先念 12 个恢复词，再当场核对下面这个 6 位动态码。对方凭此确认是你本人。</p>
          <div style="text-align:center;padding:16px 0">
            <div style="font-size:11px;color:var(--text-secondary)">本次动态码</div>
            <div style="font-size:40px;font-weight:800;letter-spacing:.16em;color:var(--primary)">{{ dynamicCode }}</div>
            <button class="nc-btn nc-btn--sm nc-btn--ghost" style="margin-top:8px" @click="refreshCode">换一个</button>
          </div>
          <div class="nc-warning-box">动态码只在当场有效。不要把恢复码发到微信或任何群聊。</div>
        </div>
        <div class="nc-card" style="margin-top:16px">
          <div style="font-weight:700;margin-bottom:4px">完成添加</div>
          <p class="nc-hint">对方念回他的名片码后，粘贴到下面完成添加。</p>
          <div class="nc-field">
            <label class="nc-label">对方名片码</label>
            <textarea v-model="pasteCard" class="nc-textarea" placeholder="粘贴对方名片码 JSON"></textarea>
          </div>
          <div class="nc-field">
            <label class="nc-label">备注（只存在你自己手机上，可留空）</label>
            <input v-model="remark" class="nc-input" placeholder="例如：老李" />
          </div>
          <button class="nc-btn nc-btn--primary nc-btn--block" :disabled="busy" @click="add">{{ busy ? '添加中…' : '添加好友' }}</button>
        </div>
      </template>
    </div>
    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<script setup lang="ts">
// 自设 NC号 · 画布 #nc-edit / #nc-saved（01 篇 S44 / S45），并为身份组兜住 `claim` 锚点
//
// 画布两块屏是同一个流程的两态（02 篇 §3.3：`/settings/nc` + `?state=saved`）：
//   ① 编辑态：navbar「设置我的NC号」→「当前：<我的号>」→ 输入新NC号 →「保存」
//   ② 结果态：navbar「设置结果」→「NC号已保存」→「你的NC号已更新为 xxx。别人可以用这个号搜索到你。」→「完成」
// 画布 caption 硬口径：NC号是自设的友好号（像微信号），方便别人搜索添加；
// 身份安全仍由随机的身份码/公钥保障，跟 NC号无关。改号不影响身份和好友关系。
// 旧号 30 天内仍可被搜到 —— 必须在提示里说清（01 篇 S45 验收项）。
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'

const router = useRouter()
const store = useAppStore()

const draft = ref('')
const busy = ref(false)
const error = ref('')
const saved = ref(false)
const savedNumber = ref('')

const current = computed(() => store.myNC)
const canSave = computed(() => draft.value.trim().length > 0 && !busy.value)

/** 画布口径：字母/数字，3–20 位，大小写不敏感但保存原样 */
function validate(name: string): string {
  if (!name) return '请输入新NC号'
  if (/\s/.test(name)) return 'NC号里不能有空格'
  if (!/^[A-Za-z0-9]+$/.test(name)) return 'NC号只能用字母或数字'
  if (name.length < 3 || name.length > 20) return 'NC号要 3–20 位'
  return ''
}

async function save() {
  if (busy.value) return
  const name = draft.value.trim()
  const bad = validate(name)
  error.value = bad
  if (bad) return
  busy.value = true
  try {
    const number = await store.setNCNumber(name)
    savedNumber.value = number
    saved.value = true
  } catch (e) {
    // 占用 / 发不出去 分开说，别让用户以为是自己输错了
    const msg = e instanceof Error ? e.message : ''
    error.value = /占用|已被|taken/i.test(msg)
      ? '这个号已经被人先占了，换一个试试。'
      : (msg || '没能保存，请检查网络或换一个转话站再试。')
  } finally { busy.value = false }
}

onMounted(() => {
  if (store.myNC) draft.value = store.myNC
})
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg>
      </button>
      <span class="nc-header__title">{{ saved ? '设置结果' : '设置我的NC号' }}</span>
    </header>

    <!-- ① 编辑态：画布 #nc-edit -->
    <div v-if="!saved" class="nc-page__body nc-page__scroll formpage">
      <div class="nc-input filled">当前：{{ current || '还没有设置' }}</div>
      <input v-model="draft" class="nc-input nc-input--edit" type="text" maxlength="20"
        placeholder="输入新NC号（字母/数字）" autocomplete="off" spellcheck="false" />
      <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
      <button class="btn-solid" :disabled="!canSave" @click="save">{{ busy ? '正在保存…' : '保存' }}</button>

      <div class="nc-honest nc-u-mt-4">
        <p>只能用字母、数字，3–20 位。先到先得。</p>
        <p>NC号是别人搜索加你好友的友好号，你可以自己设定。<strong>身份安全由身份码保障，跟NC号无关</strong>。</p>
        <p>改号不影响身份和好友关系；<strong>旧号 30 天内仍能被搜到</strong>，过期后只剩新号。</p>
      </div>
    </div>

    <!-- ② 结果态：画布 #nc-saved -->
    <div v-else class="nc-page__body nc-page__scroll formpage">
      <div class="result-big">
        <svg class="result-big__ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M7 12l3.5 3.5L17 9"/></svg>
        <div class="result-big__t">NC号已保存</div>
        <div class="result-big__s">
          你的NC号已更新为 {{ savedNumber }}。<br />别人可以用这个号搜索到你。
        </div>
      </div>
      <button class="btn-solid" @click="router.push('/me')">完成</button>
      <p class="nc-hint result-note">旧号 30 天内仍能被搜到，过期后只剩新号。身份和好友关系都没变。</p>
    </div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.formpage { background: var(--form-bg); padding: 16px; }

/* 画布 .nc-input：高 46、底 --card-bg、描边 --row-line、radius 9、padding 0 14、15px */
.nc-input {
  display: flex; align-items: center; width: 100%;
  height: 46px; padding: 0 14px; margin-bottom: 12px;
  background: var(--surface); border: 1px solid var(--row-line);
  border-radius: 9px; font-size: 15px; color: var(--text-tertiary);
  font-family: inherit; box-sizing: border-box;
}
/* 画布 .nc-input.filled：已有值用正文色 */
.nc-input.filled { color: var(--text); }
.nc-input--edit { color: var(--text); }
.nc-input--edit::placeholder { color: var(--text-tertiary); }
.nc-input--edit:focus { outline: none; border-color: var(--primary); }

/* 画布 .btn-solid：底 --brand、radius 10、padding 14、16-600、通栏 */
.btn-solid {
  display: block; width: 100%; padding: 14px; border: 0; cursor: pointer;
  background: var(--primary); color: var(--on-primary);
  border-radius: 10px; font-size: var(--font-md); font-weight: 600;
  text-align: center; font-family: inherit;
}
.btn-solid:disabled { opacity: .55; cursor: default; }

/* 画布 .result-big：居中、padding 46 20；图标 64、标题 18-600、说明 14-1.7 */
.result-big { text-align: center; padding: 46px 20px; }
.result-big__ic { width: 64px; height: 64px; color: var(--success); margin: 0 auto 16px; display: block; }
.result-big__t { font-size: var(--font-lg); font-weight: 600; color: var(--text); }
.result-big__s {
  font-size: 14px; color: var(--text-secondary);
  margin-top: 8px; line-height: 1.7;
}
.result-note { margin-top: 12px; text-align: center; }
</style>

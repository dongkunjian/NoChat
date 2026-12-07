<script setup lang="ts">
// 设置我的NC号（画布 #nc-edit → #nc-saved，01 篇 S44 / S45）
//
// 一屏两态：先填，保存成功后切到「设置结果」，不再单开一条路由。
//   编辑态：上面一条「当前：xxx」的只读框（没有号时显示「还没有设置」），
//          下面一条输入框 + 「保存」实心按钮。
//   结果态：带圈勾 + 「NC号已保存」+ 「你的NC号已更新为 xxx。」+ 「完成」。
//
// 与画布的偏差（照实现，不照画布示例值）：
//   真实号 = 你选的名字 + 4 位身份派生后缀（core/nc-number.ts 的 makeNCNumber），
//   所以结果里显示的号一定是 store.setNCNumber() 的返回值，绝不写死 xiaoming2026。
//   画布示例的 xiaoming2026 只是示意；这里如果用户输入 xiaoming2026 那号会长一截。
//
// 校验口径（01 篇 S44）：字母/数字，2–16 位（core 的 makeNCNumber 上限 16），
// 大小写不敏感（内部统一转大写）——非法 / 含空格 / 已被占用 三种错误分别提示。
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { useI18n } from '../i18n/composables/useI18n'

const router = useRouter()
const store = useAppStore()
const { t, locale } = useI18n()

const saved = ref(false)
const savedNumber = ref('')
const input = ref('')
const busy = ref(false)
const error = ref('')
const toast = ref('')

const currentNumber = computed(() => store.myNC || '')
// 译文含 <br />：按标记切段插值，禁 v-html
const resultParts = computed(() => t('nc.result.sub', { nc: savedNumber.value }).split(/<br \/>/))

function flash(msg: string) {
  toast.value = msg
  setTimeout(() => { if (toast.value === msg) toast.value = '' }, 3000)
}

/** 名字部分：只允许字母数字，2–16 位。返回错误文案，空串 = 通过。 */
function validate(raw: string): string {
  const name = raw.trim()
  if (!name) return t('nc.validate.empty')
  if (/\s/.test(name)) return t('nc.validate.space')
  if (!/^[A-Za-z0-9]+$/.test(name)) return t('nc.validate.chars')
  if (name.length < 2) return t('nc.validate.tooShort')
  if (name.length > 16) return t('nc.validate.tooLong')
  return ''
}

async function save() {
  if (busy.value) return
  error.value = ''
  const bad = validate(input.value)
  if (bad) { error.value = bad; return }

  const name = input.value.trim()
  // 和当前号同名就不用再公布一次
  if (currentNumber.value && currentNumber.value.toUpperCase().startsWith(name.toUpperCase())) {
    flash(t('nc.sameAsCurrent'))
    return
  }

  busy.value = true
  try {
    // 不做「按名字预查占用」：真实号是「名字 + 4 位身份后缀」，光一个名字查不到任何东西，
    // 查一次反而要白等 8 秒超时。冲突只会在公布时由签名与后缀校验暴露，那一步的错误照实提示。
    const number = await store.setNCNumber(name)
    savedNumber.value = number
    saved.value = true
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    error.value = msg.includes('转话站') || msg.includes('网络')
      ? t('nc.saveOffline')
      : (msg || t('nc.saveFail'))
  } finally { busy.value = false }
}

function done() {
  // 画布指向 #my-profile；真实路由 /me/profile 还没组件，先回「我」
  router.push('/me')
}

onMounted(() => { saved.value = false })
</script>

<template>
  <section class="nc-page nc-page--form">
    <header class="nc-header nc-header--center">
      <button class="nc-icon-btn" aria-label="返回" @click="router.back()">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
      <span class="nc-header__title">{{ saved ? t('nc.result.title') : t('nc.edit.title') }}</span>
      <span class="nc-header__spacer"></span>
    </header>

    <div class="nc-page__body nc-page__scroll n-body">
      <!-- 结果态（画布 #nc-saved） -->
      <template v-if="saved">
        <div class="n-result">
          <svg class="n-result__ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">
            <circle cx="12" cy="12" r="10" />
            <path d="M7 12l3.5 3.5L17 9" />
          </svg>
          <div class="n-result__title">{{ t('nc.result.saved') }}</div>
          <div class="n-result__sub">
            {{ resultParts[0] }}<br />{{ resultParts[1] }}
          </div>
        </div>
        <button class="nc-btn nc-btn--primary nc-btn--block" @click="done">{{ t('common.done') }}</button>
      </template>

      <!-- 编辑态（画布 #nc-edit） -->
      <template v-else>
        <div class="n-readonly" :class="{ 'n-readonly--empty': !currentNumber }">
          {{ currentNumber ? t('nc.edit.current', { nc: currentNumber }) : t('nc.edit.currentEmpty') }}
        </div>
        <input v-model="input" class="nc-input n-input" :placeholder="t('nc.edit.placeholder')"
          maxlength="16" autocomplete="off" spellcheck="false" @keyup.enter="save" />
        <p v-if="error" class="nc-hint nc-warn">{{ error }}</p>
        <button class="nc-btn nc-btn--primary nc-btn--block n-save" :disabled="busy" @click="save">
          {{ busy ? t('nc.busy.saving') : t('common.save') }}
        </button>
      </template>
    </div>

    <div v-if="toast" class="nc-toast">{{ toast }}</div>
  </section>
</template>

<style scoped>
/* 画布 .formpage：底 --form-bg、padding 16 */
.n-body { padding: 16px; }

/* 画布 .nc-input：46 高 / radius 9 / 15 号 / 描边 --row-line / 下间距 12；.filled 用正文色 */
.n-readonly,
.n-input {
  display: flex; align-items: center;
  width: 100%; min-height: 46px; padding: 0 14px;
  background: var(--surface); border: 1px solid var(--row-line); border-radius: 9px;
  font-size: 15px; color: var(--text); font-family: inherit;
  box-sizing: border-box;
  margin-bottom: 12px;
}
.n-readonly--empty { color: var(--text-tertiary); }

.n-input { outline: none; }
.n-input::placeholder { color: var(--text-tertiary); }
.n-input:focus { border-color: var(--primary); box-shadow: 0 0 0 3px var(--focus-ring); }

/* 画布 .btn-solid：整宽、--brand 底、radius 10、padding 14、16-600，紧跟输入框 */
.n-save { min-height: 48px; }

/* 画布 .result-big：居中、padding 46 20、图标 64、标题 18-600、说明 14-1.7 */
.n-result { text-align: center; padding: 46px 20px; }
.n-result__ico { width: 64px; height: 64px; margin: 0 auto 16px; display: block; color: var(--success); }
.n-result__title { font-size: 18px; font-weight: 600; color: var(--text); }
.n-result__sub { margin-top: 8px; font-size: 14px; line-height: 1.7; color: var(--text-secondary); }
</style>

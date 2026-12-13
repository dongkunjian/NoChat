<script setup lang="ts">
// 身份生成页 · 画布 #identity（01 篇 S03）
// logo 70/radius 16、h2 22「创建/登录身份」、两行 tag 14-1.7、主按钮「创建身份」、
// 次按钮「我已有身份」、底部版本号「NoChat vX.Y.Z」（版本读构建注入，不写死）。
// 画布 caption 硬口径：身份只在这台手机上生成；已有身份走「接入」，本机不出码。
import { useRouter } from 'vue-router'
import { VERSION } from '../core/update'
import { useI18n } from '../i18n/composables/useI18n'

const router = useRouter()
const { t, locale } = useI18n()
const logoSrc = (window as any).__NC_LOGO__ || (import.meta.env.BASE_URL + 'nc-logo-vector.svg')

function create() { router.push('/identity/create') }
/** 我已有身份 → 接入已有身份（选扫描 / 输入身份码） */
function existing() { router.push('/identity/restore') }
</script>

<template>
  <section class="nc-page nc-page--list identity">
    <img class="identity__logo" :src="logoSrc" alt="NoChat" />
    <h2 class="identity__h2">{{ t('identity.create.title') }}</h2>
    <div class="identity__tag">
      {{ t('identity.create.desc') }}
    </div>

    <button class="identity__main" @click="create">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6"/></svg>
      {{ t('identity.create.cta') }}
    </button>
    <button class="identity__sub" @click="existing">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l2 2M14 9l2 2"/></svg>
      {{ t('identity.create.have') }}
    </button>

    <div class="identity__version">{{ t('identity.version', { version: VERSION }) }}</div>
  </section>
</template>

<style scoped>
/* 画布 .identity：底 --list-bg、padding 80 30 30、居中列 */
.identity {
  flex: 1; display: flex; flex-direction: column; align-items: center;
  padding: 80px 30px 30px; text-align: center;
}
.identity__logo { width: 70px; height: 70px; border-radius: 16px; flex: none; }
.identity__h2 { margin: 22px 0 10px; font-size: var(--font-xl); font-weight: 700; color: var(--text); }
.identity__tag {
  font-size: 14px; color: var(--text-secondary);
  line-height: 1.7; margin-bottom: 36px; text-align: center;
}

/* 画布 .identity .btn-main：radius 12、padding 15、16-600、gap 8 */
.identity__main {
  width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px;
  background: var(--primary); color: var(--on-primary); border: none;
  border-radius: 12px; padding: 15px; font-size: var(--font-md); font-weight: 600;
  cursor: pointer; font-family: inherit;
}
.identity__main svg { width: 19px; height: 19px; }

/* 画布 .identity .btn-sub：底 --card-bg、--brand-deep 字、品牌描边、radius 12、margin-top 12 */
.identity__sub {
  width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px;
  margin-top: 12px; background: var(--surface); color: var(--primary-deep);
  border: 1px solid var(--brand-line); border-radius: 12px;
  padding: 14px; font-size: 15px; cursor: pointer; font-family: inherit;
}
.identity__sub svg { width: 18px; height: 18px; }

/* 画布 .identity .version：margin-top auto、padding-top 28、12px、--text-3 */
.identity__version {
  margin-top: auto; padding-top: 28px;
  font-size: var(--font-xs); color: var(--text-tertiary); letter-spacing: .5px;
}
</style>

<script setup lang="ts">
import NcIcon from '../components/NcIcon.vue'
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
      <NcIcon name="user" :size="20" />
      {{ t('identity.create.cta') }}
    </button>
    <button class="identity__sub" @click="existing">
      <NcIcon name="key-round" :size="20" />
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
.identity__logo { width: 70px; height: 70px; border-radius: 12px; flex: none; }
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

.identity { padding: 72px 24px 24px; background: var(--bg); }
.identity__h2 { font-size: 24px; font-weight: 600; color: var(--text); }
.identity__tag { font-size: 14px; line-height: 1.7; color: var(--text-secondary); }
.identity__main { min-height: 48px; border-radius: 8px; }
.identity__sub { min-height: 48px; border-radius: 8px; color: var(--primary); border-color: var(--border); }
.identity__version { font-size: 12px; color: var(--text-tertiary); }
</style>

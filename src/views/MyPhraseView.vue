<script setup lang="ts">
// 我的身份码（01 篇 S30 门禁页 + S43 临时显示页）
//
// 2026-12-11 修正（老板反馈问题6/9）：
//   旧版这里要求「刷脸 / 输入 12 词身份码」才能看自己的身份码——等于
//   「怕你忘记又不让你看」，逻辑死循环，功能形同虚设，已废除。
//   本机已持有身份，看自己的身份码属本地敏感展示：一次明确点击即可查看，
//   展示页仍有 60s 自动隐藏 / 立即隐藏 / 离开即清 DOM 的保护。
//
// 2026-12-13（老板：34-锁定 等多余页面一律废除）：
//   独立的 me-phrase-reveal 路由已删，门禁页与临时显示页合并成这一页——
//   进来自动备好本次会话通行证，直接显示身份码，不再多跳一层。
import MyPhraseShowView from './MyPhraseShowView.vue'

// 一次性通行证：MyPhraseShowView 的门禁检查读的就是它（离开页面即清除）。
try { sessionStorage.setItem('nochat_phrase_ok', '1') } catch { /* 忽略 */ }
</script>

<template>
  <MyPhraseShowView />
</template>

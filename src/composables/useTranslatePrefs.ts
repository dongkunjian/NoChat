// 消息翻译偏好（共享单例）：设置页与聊天页读写同一份状态。
// 同标签页内用模块级 ref 保证响应式同步；跨标签页用 storage 事件同步。
// 译文只增不改，偏好只存本机 localStorage，不进协议/中继、不上传。
import { ref } from 'vue'
import {
  SUPPORTED_LANGUAGES, DEFAULT_TARGET_LANG,
  type Lang,
} from '../core/translate'

const AUTO_KEY = 'trans-auto'
const LANG_KEY = 'trans-lang'

/** 模块级单例：任何组件 import 后拿到同一份响应式状态。 */
const autoTranslate = ref<boolean>(localStorage.getItem(AUTO_KEY) === '1')
const _lang = localStorage.getItem(LANG_KEY) as Lang | null
const targetLang = ref<Lang>(_lang && SUPPORTED_LANGUAGES.includes(_lang) ? _lang : DEFAULT_TARGET_LANG)

function persist() {
  try {
    localStorage.setItem(AUTO_KEY, autoTranslate.value ? '1' : '0')
    localStorage.setItem(LANG_KEY, targetLang.value)
  } catch { /* 存储不可用时忽略 */ }
}

function setAutoTranslate(on: boolean) { autoTranslate.value = on; persist() }
function setTargetLang(l: Lang) { targetLang.value = l; persist() }

// 跨标签页同步：别的标签页改了偏好，本标签页跟着变。
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    try {
      if (e.key === AUTO_KEY) autoTranslate.value = e.newValue === '1'
      if (e.key === LANG_KEY) {
        const l = e.newValue as Lang | null
        if (l && SUPPORTED_LANGUAGES.includes(l)) targetLang.value = l
      }
    } catch { /* 忽略 */ }
  })
}

export function useTranslatePrefs() {
  return { autoTranslate, targetLang, setAutoTranslate, setTargetLang }
}

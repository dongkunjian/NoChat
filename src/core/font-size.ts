/**
 * 字体大小档位（老板 2026-12-12：微信式 7 档滑块）
 *
 * 真源：本文件。--font-scale 写在 documentElement 上，
 * theme.css 的 --font-* 全部是 calc(Npx * var(--font-scale))，档位一变全局缩放。
 * 存储键 nochat-font-scale（旧 3 档的 small/normal/large 仍是合法档名，自然迁移）。
 */

export type FontScale =
  | 'xsmall'
  | 'small'
  | 'normal'
  | 'large'
  | 'xlarge'
  | 'xxlarge'
  | 'huge'

/** 档位顺序（下标 0–6，与滑块 min=0/max=6/step=1 一一对应） */
export const FONT_SCALE_ORDER: readonly FontScale[] = [
  'xsmall',
  'small',
  'normal',
  'large',
  'xlarge',
  'xxlarge',
  'huge',
]

/** 档位 → 根字号缩放系数（写入 --font-scale） */
export const FONT_SCALE_VALUE: Record<FontScale, number> = {
  xsmall: 0.8,
  small: 0.9,
  normal: 1,
  large: 1.1,
  xlarge: 1.2,
  xxlarge: 1.32,
  huge: 1.45,
}

export const FONT_SCALE_KEY = 'nochat-font-scale'

function isFontScale(v: unknown): v is FontScale {
  return typeof v === 'string' && (FONT_SCALE_ORDER as readonly string[]).includes(v)
}

/** 读用户档位偏好；无记录/非法值 → 标准（normal） */
export function getFontScalePref(): FontScale {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(FONT_SCALE_KEY)
  } catch {
    return 'normal'
  }
  return isFontScale(raw) ? raw : 'normal'
}

/** 写档位偏好并立即生效 */
export function setFontScalePref(p: FontScale): void {
  try {
    localStorage.setItem(FONT_SCALE_KEY, p)
  } catch {
    /* 隐私模式等写入失败不阻断预览 */
  }
  applyFontScale(p)
}

/** 把档位应用到根节点 --font-scale；缺省读当前偏好（SSR/测试无 document 时静默跳过） */
export function applyFontScale(p?: FontScale): void {
  if (typeof document === 'undefined') return
  const level = p ?? getFontScalePref()
  document.documentElement.style.setProperty('--font-scale', String(FONT_SCALE_VALUE[level]))
}

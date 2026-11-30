// 头像处理：选图后拖动、缩放，裁成正方形并压缩，再放进资料签名。
// 纯 canvas 实现，无第三方依赖。

/** 从文件读出 Image，用于裁切预览 */
export function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onerror = () => reject(new Error('读取失败'))
    r.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('图片打不开'))
      img.onload = () => resolve(img)
      img.src = String(r.result)
    }
    r.readAsDataURL(file)
  })
}

/**
 * 把图片按预览时的同样变换画到正方形画布，导出 dataURL。
 * 约定（屏幕坐标，单位 px）：
 *   view = 裁切框边长；
 *   base = 图片等比铺满 view 时的绘制边长；
 *   draw = base * scale = 实际绘制边长；
 *   (dx, dy) = 绘制区域左上角相对裁切框左上角的偏移。
 * 预览与导出用同一套 (base, scale, dx, dy)，thus 所见即所得。
 */
export function cropAvatar(
  img: HTMLImageElement,
  outSize: number,
  view: number,
  base: number,
  scale: number,
  dx: number,
  dy: number,
): string {
  const draw = base * scale
  const canvas = document.createElement('canvas')
  canvas.width = outSize
  canvas.height = outSize
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, outSize, outSize)
  const k = outSize / view // 屏幕 -> 输出 比例
  ctx.drawImage(img, dx * k, dy * k, draw * k, draw * k)
  return canvas.toDataURL('image/jpeg', 0.82)
}

/** 图片等比铺满 view 方框时的绘制边长（最小缩放，不留白） */
export function coverBase(img: HTMLImageElement, view: number): number {
  return Math.max(view / img.naturalWidth, view / img.naturalHeight) * Math.max(img.naturalWidth, img.naturalHeight)
}

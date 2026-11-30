// 头像处理：选图后拖动、缩放，等比裁成正方形并压缩，再放进资料签名。
// 纯 canvas 实现，无第三方依赖。关键：始终保持图片原始宽高比，绝不拉伸变形。

export type CoverSize = { w: number; h: number }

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
 * 图片等比铺满 view×view 方框时，在屏幕上的绘制宽高。
 * 宽高按原图比例计算，短边会超出框（之后靠拖动/缩放取中间一块），绝不拉伸。
 */
export function coverSize(img: HTMLImageElement, view: number): CoverSize {
  const fit = Math.max(view / img.naturalWidth, view / img.naturalHeight)
  return { w: img.naturalWidth * fit, h: img.naturalHeight * fit }
}

/**
 * 按预览时的同样变换裁切，导出正方形 dataURL。所见即所得，且不变形。
 * 约定（屏幕坐标 px）：
 *   view = 裁切框边长（正方形）；
 *   dispW/dispH = 图片在屏幕上的实际绘制宽高（保持原图比例）；
 *   (dx, dy) = 绘制区域左上角相对裁切框左上角的偏移（<=0）。
 * 裁切框覆盖的源图区域恒为正方形（view×view 对应源图 view/r × view/r），
 * 输出到 outSize×outSize 正方形，比例 1:1，因此不会变形。
 */
/**
 * 计算裁切框覆盖的源图区域（纯函数，便于单测）。
 * 返回 { sx, sy, sSize } —— 源图上要裁的正方形区域（sSize×sSize）。
 * view=裁切框边长；dispW/dispH=图片屏幕绘制宽高；(dx,dy)=绘制图左上角偏移。
 */
export function cropRect(view: number, dispW: number, dispH: number, dx: number, dy: number, natW: number) {
  const r = natW / dispW // 屏幕像素 -> 源图像素（宽高同一比例，保证不变形）
  return { sx: -dx * r, sy: -dy * r, sSize: view * r }
}

export function cropAvatar(
  img: HTMLImageElement,
  outSize: number,
  view: number,
  dispW: number,
  dispH: number,
  dx: number,
  dy: number,
): string {
  const { sx, sy, sSize } = cropRect(view, dispW, dispH, dx, dy, img.naturalWidth)
  const canvas = document.createElement('canvas')
  canvas.width = outSize
  canvas.height = outSize
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, outSize, outSize)
  // 源区域宽高均为 sSize（正方形），输出也是正方形 → 恒定 1:1，不会变形
  ctx.drawImage(img, sx, sy, sSize, sSize, 0, 0, outSize, outSize)
  return canvas.toDataURL('image/jpeg', 0.82)
}

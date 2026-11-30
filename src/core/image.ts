// 图片发送前本地压缩：大图缩到最大边 1280、JPEG 质量 0.72，避免超过中继事件大小限制。
// 压缩在本地完成，不上传任何服务。
export async function compressImage(file: File | Blob, maxEdge = 960, quality = 0.68): Promise<{ dataUrl: string; mime: string }> {
  const src = await blobToDataUrl(file)
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      let { width: w, height: h } = img
      const scale = Math.min(1, maxEdge / Math.max(w, h))
      w = Math.max(1, Math.round(w * scale))
      h = Math.max(1, Math.round(h * scale))
      const canvas = document.createElement('canvas')
      canvas.width = w; canvas.height = h
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, w, h)
      // 透明 PNG 转 JPEG 会变黑底，统一用 JPEG（照片类为主）
      resolve({ dataUrl: canvas.toDataURL('image/jpeg', quality), mime: 'image/jpeg' })
    }
    img.onerror = () => resolve({ dataUrl: src, mime: file.type || 'image/*' }) // 失败则原样
    img.src = src
  })
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error('读取失败'))
    r.readAsDataURL(blob)
  })
}

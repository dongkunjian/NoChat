// 设备配对（添加设备 / 换设备继续用）的 core 能力。
// 老板要的「管理我的设备 → 添加设备 → 弹二维码 → 手机扫一下登录同一号」：
// 老设备把恢复码编进二维码，新设备扫码后 restoreFromPhrase 还原同一身份。
//
// 铁律：
// - 恢复码等于身份。二维码内容等同把恢复码给对方，只能扫自己的设备，别给别人。
// - 配对链接跟随「当前站点」——从哪个镜像/种子打开就指向哪个，GitHub 挂了也能配。
// - 二维码里只带恢复词和主设备控制公钥，不带聊天记录、不带别的隐私。

import { getIdentity } from './db'
import { fromHex } from './crypto'
import { bytesToPhrase } from './mnemonic'
import { pairingUrl } from './config'
import { myControlPub } from './device'

export interface DevicePairingQr {
  /** 二维码内容：指向当前站点的 #/pair 深度链接，手机扫码即打开恢复页 */
  url: string
  /** 12 个恢复词（明文）。PC 没摄像头时可直接复制给手机手动输入 */
  phrase: string
  /** 主设备控制公钥，新设备配对后据此认主、不再自持管理密钥 */
  controlPub: string
}

/**
 * 生成「添加设备」的二维码内容。
 * 从本机已保存的身份 seed 反推出恢复词（初次生成时那 12 个词），
 * 因此换设备、装了很久之后，依然能随时出示，不需要当初手抄的纸。
 */
export async function devicePairingQr(base?: string): Promise<DevicePairingQr> {
  const id = await getIdentity()
  if (!id) throw new Error('这台设备还没有身份，先建号再添加设备')
  const phrase = bytesToPhrase(fromHex(id.seedHex))
  const controlPub = await myControlPub()
  return { url: pairingUrl(phrase, controlPub, base), phrase, controlPub }
}

/** 纯函数版：给定身份 seedHex → 恢复词，便于无 IndexedDB 环境下测试。 */
export function phraseFromSeedHex(seedHex: string): string {
  return bytesToPhrase(fromHex(seedHex))
}

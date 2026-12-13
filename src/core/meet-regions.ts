// 遇见功能预设区域（只允许下拉选择，不允许手输；不含任何坐标/GPS）。
// 全球项目：中国走省/市/区；海外走国家/一级行政区/代表城市。
// 数据源（2026-12-14 生成）：
// - 中国：Administrative-divisions-of-China pca-code（全量省市区）
// - 海外：countries-states-cities-database（223 国，一级行政区 + 每州最多 12 个代表城市）
import { CHINA_REGIONS } from './regions-cn'
import { WORLD_COUNTRIES } from './regions-world'

export interface ChinaRegion {
  province: string
  cities: Array<{ city: string; districts: string[] }>
}
export interface WorldCountry {
  country: string
  states: Array<{ state: string; cities: string[] }>
}

export { CHINA_REGIONS, WORLD_COUNTRIES }

export type RegionScope = 'cn' | 'world'

/** 下拉第一级：中国省份 + 全球国家（去重后按中文排序）。 */
export const REGION_ROOTS: Array<{ scope: RegionScope; name: string }> = [
  ...CHINA_REGIONS.map(r => ({ scope: 'cn' as const, name: r.province })),
  ...WORLD_COUNTRIES.map(c => ({ scope: 'world' as const, name: c.country }))
].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))

/** 区域串统一为「一级-二级-三级」；中国是省-市-区，海外是国家-州-城市。 */
export function areaOf(root: string, second: string, third: string): string {
  return [root, second, third].filter(Boolean).join('-')
}

export function splitArea(area: string): { root: string; second: string; third: string } {
  const [root = '', second = '', third = ''] = String(area || '').split('-')
  return { root, second, third }
}

/** 名片页信息行只显示后两级（中国：市 · 区；海外：州 · 城市），不含更精确信息。 */
export function areaShort(area: string): string {
  const { second, third } = splitArea(area)
  return [second, third].filter(Boolean).join(' · ')
}

/** 第一级选中后的二级选项。 */
export function secondOptions(root: string): string[] {
  const cn = CHINA_REGIONS.find(r => r.province === root)
  if (cn) return cn.cities.map(c => c.city)
  const world = WORLD_COUNTRIES.find(c => c.country === root)
  if (world) return world.states.map(s => s.state)
  return []
}

/** 第二级选中后的三级选项。 */
export function thirdOptions(root: string, second: string): string[] {
  const cn = CHINA_REGIONS.find(r => r.province === root)
  if (cn) return cn.cities.find(c => c.city === second)?.districts || []
  const world = WORLD_COUNTRIES.find(c => c.country === root)
  if (world) return world.states.find(s => s.state === second)?.cities || []
  return []
}

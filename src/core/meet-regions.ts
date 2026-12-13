// 遇见功能预设区域（只允许下拉选择，不允许手输；不含任何坐标/GPS）。
export interface MeetRegion {
  province: string
  cities: Array<{ city: string; districts: string[] }>
}

export const MEET_REGIONS: MeetRegion[] = [
  {
    province: '浙江省', cities: [
      { city: '杭州市', districts: ['西湖区', '上城区', '滨江区', '余杭区'] },
      { city: '宁波市', districts: ['海曙区', '鄞州区'] }
    ]
  },
  {
    province: '北京市', cities: [
      { city: '北京市', districts: ['朝阳区', '海淀区', '东城区', '西城区'] }
    ]
  },
  {
    province: '上海市', cities: [
      { city: '上海市', districts: ['浦东新区', '徐汇区', '静安区', '黄浦区'] }
    ]
  },
  {
    province: '广东省', cities: [
      { city: '广州市', districts: ['天河区', '越秀区', '海珠区'] },
      { city: '深圳市', districts: ['南山区', '福田区', '罗湖区'] }
    ]
  },
  {
    province: '四川省', cities: [
      { city: '成都市', districts: ['武侯区', '锦江区', '高新区'] }
    ]
  }
]

/** 区域串统一为「省-市-区」，只到区县，不含街道/坐标。 */
export function areaOf(province: string, city: string, district: string): string {
  return [province, city, district].filter(Boolean).join('-')
}

export function splitArea(area: string): { province: string; city: string; district: string } {
  const [province = '', city = '', district = ''] = String(area || '').split('-')
  return { province, city, district }
}

/** 名片页信息行只显示「市 · 区」，不显示省/街道/坐标。 */
export function areaShort(area: string): string {
  const { city, district } = splitArea(area)
  return [city, district].filter(Boolean).join(' · ')
}

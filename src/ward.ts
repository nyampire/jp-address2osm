import { readFileSync } from 'node:fs'

// cities は「静岡県浜松市」のように、都道府県から市までをつないだ名前
export type WardMatch = { ward: string; cities: string[] }
export type WardFinder = (text: string) => WardMatch | undefined

type Index = { data: { pref: string; cities: { city: string; ward?: string }[] }[] }

// 住所データの索引（<base>.json）から、政令指定都市の区の名前で始まる文字列に、その区がある市を返す関数を作る。
// 東京23区は市を補う必要が無いので含めない
export function createWardFinder(apiBasePath: string): WardFinder {
  const index = JSON.parse(readFileSync(`${apiBasePath}.json`, 'utf8')) as Index
  const wards = new Map<string, string[]>()
  for (const { pref, cities } of index.data) {
    for (const { city, ward } of cities) {
      if (!ward) continue
      const found = wards.get(ward)
      if (found) found.push(pref + city)
      else wards.set(ward, [pref + city])
    }
  }
  return (text) => {
    // 保土ヶ谷区 と 保土ケ谷区 のような表記の違いを揃える
    const unified = text.replaceAll('ヶ', 'ケ')
    for (const [ward, cities] of wards) {
      if (unified.startsWith(ward)) return { ward, cities }
    }
    return undefined
  }
}

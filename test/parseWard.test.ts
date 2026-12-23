import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseAddress } from '../src/parse.ts'
import type { ParseDeps } from '../src/parse.ts'
import type { NormalizeResult } from '../vendor/nja-osm-tags/src/index.ts'

// 市の名前が無く、区の名前で始まる入力の扱い。正規化の結果は住所の文字列ごとに決めておく
const load = (name: string) => JSON.parse(readFileSync(new URL(`../vendor/nja-osm-tags/test/fixtures/${name}`, import.meta.url), 'utf8')).cases
const cases: { label: string; result: NormalizeResult }[] = load('cases.json')
const unresolved = cases.find((c) => c.label === 'machiaza-unresolved')!.result
const resolved = cases.find((c) => c.label === 'verified/丁目なし')!.result
const areaOnly: NormalizeResult = { ...structuredClone(unresolved), other: '' }

function setup(cities: string[], results: Record<string, NormalizeResult | 'throw'>) {
  const logged: { address: string; reason: string }[] = []
  const calls: string[] = []
  const deps: ParseDeps = {
    normalize: async (s) => {
      calls.push(s)
      const r = results[s] ?? unresolved
      if (r === 'throw') throw new Error('boom')
      return r
    },
    judge: () => '',
    logFailure: (e) => { logged.push(e) },
    findWard: (s) => s.startsWith('緑区') ? { ward: '緑区', cities } : undefined,
  }
  return { deps, logged, calls }
}

test('町字が見つかる市が1つなら、その市を補って分割し、補ったことを伝え、記録しない', async () => {
  const s = setup(['甲県甲市', '乙県乙市'], { '乙県乙市緑区町1-3': resolved })
  const r = await parseAddress('緑区町1-3', s.deps)
  assert.equal(r.result, 'jukyo')
  assert.match(r.message, /^住居表示の住所です。.*市の名前が無いため、乙県乙市を補いました。$/)
  assert.deepEqual(s.logged, [])
})

test('町字が見つかる市が2つ以上なら、タグを返さずに市を伝え、記録しない', async () => {
  const s = setup(['甲県甲市', '乙県乙市', '丙県丙市'], { '甲県甲市緑区町1-3': resolved, '丙県丙市緑区町1-3': resolved })
  const r = await parseAddress('〒100-0001 緑区町1-3', s.deps)
  assert.equal(r.result, 'unresolved')
  assert.deepEqual(r.candidates, [])
  assert.match(r.message, /甲県甲市、丙県丙市/)
  assert.doesNotMatch(r.message, /乙県乙市|記録します/)
  assert.deepEqual(r.segments.map((x) => [x.role, x.value, x.tagged]), [['postcode', '100-0001', false], ['remainder', '緑区町1-3', false]])
  assert.deepEqual(s.logged, [])
})

test('どの市にも町字が無ければ、今までどおり分割できない住所として記録する', async () => {
  const s = setup(['甲県甲市'], {})
  const r = await parseAddress('緑区町1-3', s.deps)
  assert.equal(r.result, 'unresolved')
  assert.match(r.message, /記録します/)
  assert.deepEqual(s.logged, [{ address: '緑区町1-3', reason: 'machiaza-unresolved' }])
})

test('正規化に失敗した市があれば、1つに決まったとはみなさない', async () => {
  const s = setup(['甲県甲市', '乙県乙市'], { '甲県甲市緑区町1-3': resolved, '乙県乙市緑区町1-3': 'throw' })
  const r = await parseAddress('緑区町1-3', s.deps)
  assert.equal(r.result, 'unresolved')
  assert.equal(s.logged.length, 1)
})

test('区の名前だけの入力は、区のある市が1つなら area を返す', async () => {
  const s = setup(['甲県甲市'], { '甲県甲市緑区': areaOnly })
  const r = await parseAddress('緑区', s.deps)
  assert.equal(r.result, 'area')
  assert.match(r.message, /甲県甲市を補いました。$/)
  assert.deepEqual(s.logged, [])
})

test('区の名前だけの入力は、区のある市が2つ以上ならタグを返さずに市を伝える', async () => {
  const s = setup(['甲県甲市', '乙県乙市'], {})
  const r = await parseAddress('緑区', s.deps)
  assert.equal(r.result, 'unresolved')
  assert.match(r.message, /甲県甲市、乙県乙市/)
  assert.deepEqual(s.logged, [])
})

test('そのまま分割できた入力では、市を探さない', async () => {
  const s = setup(['甲県甲市'], { '緑区町1-3': resolved })
  const r = await parseAddress('緑区町1-3', s.deps)
  assert.equal(r.result, 'jukyo')
  assert.doesNotMatch(r.message, /補いました/)
  assert.ok(s.calls.every((c) => c === '緑区町1-3'))
})

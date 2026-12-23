import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createWardFinder } from '../src/ward.ts'

function finder() {
  const base = join(mkdtempSync(join(tmpdir(), 'ward-')), 'ja')
  writeFileSync(`${base}.json`, JSON.stringify({
    data: [
      { pref: '東京都', cities: [{ city: '中央区' }, { city: '千代田区' }] },
      { pref: '神奈川県', cities: [{ city: '横浜市', ward: '保土ケ谷区' }, { city: '相模原市', ward: '中央区' }] },
      { pref: '千葉県', cities: [{ city: '千葉市', ward: '中央区' }, { county: '印旛郡', city: '栄町' }] },
    ],
  }))
  return createWardFinder(base)
}

test('政令指定都市の区で始まる文字列に、その区がある市を全部返す', () => {
  assert.deepEqual(finder()('中央区富士見1-1'), { ward: '中央区', cities: ['神奈川県相模原市', '千葉県千葉市'] })
})

test('東京23区にしか無い区と、区で始まらない文字列には undefined を返す', () => {
  const find = finder()
  assert.equal(find('千代田区丸の内1-1'), undefined)
  assert.equal(find('千葉市中央区富士見1-1'), undefined)
  assert.equal(find('存在区中川1-1'), undefined)
})

test('区の名前の小さいヶは、大きいケと同じに扱う', () => {
  assert.deepEqual(finder()('保土ヶ谷区川辺町2-9'), { ward: '保土ケ谷区', cities: ['神奈川県横浜市'] })
})

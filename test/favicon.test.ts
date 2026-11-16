import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path: string) => readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8')

test('共通のスタイルの部品が /favicon.svg を favicon として参照する', () => {
  assert.match(read('partials/style.html'), /<link rel="icon" href="\/favicon\.svg" type="image\/svg\+xml">/)
})

test('favicon.svg は明るい画面と暗い画面でアクセントの色を切り替える', () => {
  const svg = read('favicon.svg')
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 32 32">/)
  assert.match(svg, /#23665a/)
  assert.match(svg, /@media \(prefers-color-scheme: dark\)/)
  assert.match(svg, /#6cc2b0/)
  assert.match(svg, /rotate\(45 16 16\)/)
})

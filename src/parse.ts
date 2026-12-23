import { toOsmTags } from '../vendor/nja-osm-tags/src/index.ts'
import type { NormalizeResult, NumberJudgement, OsmTags } from '../vendor/nja-osm-tags/src/index.ts'
import type { FailureEntry } from './failureLog.ts'
import { extractPostcode } from './postcode.ts'
import { buildResponse, cityUndecidedResponse } from './response.ts'
import type { ParseResponse } from './types.ts'
import type { WardFinder } from './ward.ts'

export type ParseDeps = {
  normalize: (s: string, options?: { level?: number }) => Promise<NormalizeResult>
  judge: (tags: OsmTags) => NumberJudgement
  logFailure: (entry: FailureEntry) => void
  findWard: WardFinder
}

// 郵便番号のほかに読めたものが無い応答。failed は正規化に失敗したとき
function postcodeResponse(postcode: string | undefined, failed = false): ParseResponse {
  return buildResponse({
    postcode,
    conversion: { tags: {}, numberSource: 'none', noNumberReason: 'machiaza-unresolved', extra: {} },
    other: '',
    judgement: '',
    failed,
  })
}

// 町字までの段階の other。失敗したり別の町字を選んだりしたら undefined にし、通常の other に任せる。
// 失敗は応答に影響させず、記録もしない
async function townLevelOther(rest: string, full: NormalizeResult, deps: ParseDeps): Promise<string | undefined> {
  try {
    const town = await deps.normalize(rest, { level: 3 })
    const id = full.metadata?.machiAza?.machiaza_id
    return id && id === town.metadata?.machiAza?.machiaza_id ? (town.other ?? '') : undefined
  } catch {
    return undefined
  }
}

// 区の名前で始まる入力に補う市の候補。町字が見つかる市だけを返し、区の名前だけの入力ではその区がある市を全部返す。
// 正規化に失敗した市があると、残りの市に決めてよいか分からないので、候補なしにする
async function citiesForWard(rest: string, deps: ParseDeps): Promise<string[]> {
  const match = deps.findWard(rest)
  if (!match) return []
  if (rest.length === match.ward.length) return match.cities
  const found: string[] = []
  try {
    for (const city of match.cities) {
      const { tags } = toOsmTags(await deps.normalize(city + rest, { level: 3 }), { country: false })
      if (tags['addr:quarter'] || tags['addr:neighbourhood']) found.push(city)
    }
  } catch {
    return []
  }
  return found
}

export async function parseAddress(address: string, deps: ParseDeps): Promise<ParseResponse> {
  const { postcode, rest } = extractPostcode(address)
  if (!rest) {
    const response = postcodeResponse(postcode)
    if (response.result === 'unresolved') deps.logFailure({ address, reason: 'empty' })
    return response
  }

  let result: NormalizeResult
  try {
    result = await deps.normalize(rest)
  } catch {
    // 例外の中身に住所が含まれうるので、ここでは出力せず理由だけ記録する
    deps.logFailure({ address, reason: 'normalize-error' })
    return postcodeResponse(postcode, true)
  }

  const response = await respond(postcode, rest, result, deps)
  if (response.result !== 'unresolved') return response
  const supplemented = await supplementCity(postcode, rest, deps)
  if (supplemented) return supplemented
  deps.logFailure({ address, reason: 'machiaza-unresolved' })
  return response
}

// 区の名前で始まる入力に市の名前を補って分割する。当てはまる市が複数あればそれを伝える応答を、
// 無ければ undefined を返す
async function supplementCity(postcode: string | undefined, rest: string, deps: ParseDeps): Promise<ParseResponse | undefined> {
  const cities = await citiesForWard(rest, deps)
  if (cities.length > 1) return cityUndecidedResponse(postcode, rest, cities)
  const city = cities[0]
  if (!city) return undefined
  let result: NormalizeResult
  try {
    result = await deps.normalize(city + rest)
  } catch {
    return undefined
  }
  const response = await respond(postcode, city + rest, result, deps)
  if (response.result === 'unresolved') return undefined
  return { ...response, message: `${response.message}入力に市の名前が無いため、${city}を補いました。` }
}

// 正規化の結果から応答を作る。rest は正規化に渡した文字列
async function respond(postcode: string | undefined, rest: string, result: NormalizeResult, deps: ParseDeps): Promise<ParseResponse> {
  const conversion = toOsmTags(result, { country: false })
  // judge は台帳を引くので、番地を推定したときだけ呼ぶ
  const judgement = conversion.numberSource === 'inferred' ? deps.judge(conversion.tags) : ''
  const chiban = result.metadata?.chiban
  const chibanNumber = chiban
    ? [chiban.prc_num1, chiban.prc_num2, chiban.prc_num3].filter(Boolean).join('-')
    : undefined

  // 町字が決まった住所だけ、町字までの段階でも呼ぶ。NJA は照合できた番地を other から取り除くので、
  // addr:full の番地は貼った文字列に近いこの結果から取る
  const unresolved = conversion.numberSource === 'none' && (!conversion.noNumberReason || conversion.noNumberReason === 'machiaza-unresolved')
  const townOther = unresolved
    ? undefined
    : await townLevelOther(rest, result, deps)

  return buildResponse({ postcode, conversion, other: result.other ?? '', townOther, chibanNumber, judgement })
}

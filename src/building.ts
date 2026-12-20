// 末尾から順に部屋番号、階を剥がし、残りを建物名にする
// 地下階（B1F、地下1階）は、OSM で最も多い書き方に合わせて B1 のように B を付ける。
// 階の数字や B の前が英字や数字のもの（CLUB1F など）は、建物名の一部かもしれないので建物名に残す
const UNIT = /(\d+)号室?$/
const FLOOR = /(?:(地下\s*|(?<![A-Za-z\d])B)|(?<![A-Za-z\d]))(\d+)(?:F|階)$/i

export function splitBuilding(rest: string): { 'addr:housename'?: string; 'addr:floor'?: string; 'addr:unit'?: string } {
  let text = rest.normalize('NFKC').trim()
  const out: { 'addr:housename'?: string; 'addr:floor'?: string; 'addr:unit'?: string } = {}

  const unit = UNIT.exec(text)
  if (unit) {
    out['addr:unit'] = unit[1]
    text = text.slice(0, unit.index).trimEnd()
  }
  const floor = FLOOR.exec(text)
  if (floor) {
    out['addr:floor'] = (floor[1] ? 'B' : '') + floor[2]
    text = text.slice(0, floor.index).trimEnd()
  }

  const housename = text.trim()
  // 出した順序を揃えるため、建物名は最後に先頭へ差し込む
  return housename ? { 'addr:housename': housename, ...out } : out
}

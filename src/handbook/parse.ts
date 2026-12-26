// Splits an article's text into blocks. Text.tsx says what the text may hold.

export type Block =
  | { kind: 'h' | 'h3' | 'p'; text: string }
  | { kind: 'ul' | 'ol' | 'check'; items: string[] }
  | { kind: 'table'; rows: string[][] }
  | { kind: 'pics'; pics: { file: string; text: string }[] }
  | { kind: 'beside'; file: string; name: string; text: string }
  | { kind: 'fold'; title: string; inside: Block[] }
  | { kind: 'bars'; tabs: string[]; rows: { name: string; values: number[] }[] }

const cells = (l: string) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

export function parse(source: string): Block[] {
  const lines = source.split('\n')
  const out: Block[] = []
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim()
    if (!l) continue
    const until = (stop: (x: string) => boolean) => {
      const got: string[] = []
      while (i < lines.length && !stop(lines[i].trim())) got.push(lines[i++].trim())
      return got
    }
    if (l.startsWith('+++ ')) {
      i++
      out.push({ kind: 'fold', title: l.slice(4), inside: parse(until((x) => x === '+++').join('\n')) })
    } else if (l.startsWith('%% bars ')) {
      i++
      out.push({ kind: 'bars', tabs: cells(l.slice(8)), rows: until((x) => x === '%%').map((r) => cells(r)).map(([name, ...v]) => ({ name, values: v.map(Number) })) })
    } else if (l.startsWith('[ ] ')) {
      out.push({ kind: 'check', items: until((x) => !x.startsWith('[ ] ')).map((x) => x.slice(4)) })
      i--
    } else if (l.startsWith('### ')) out.push({ kind: 'h3', text: l.slice(4) })
    else if (l.startsWith('## ')) out.push({ kind: 'h', text: l.slice(3) })
    else if (l.startsWith('|')) {
      out.push({ kind: 'table', rows: until((x) => !x.startsWith('|')).filter((r) => !/^[|\s:-]+$/.test(r)).map(cells) })
      i--
    } else if (l.startsWith('![')) {
      const pics = until((x) => !x.startsWith('![')).flatMap((x) => {
        const m = /^!\[(.*)\]\(([\w.-]+)\)$/.exec(x)
        return m ? [{ text: m[1], file: m[2] }] : []
      })
      out.push({ kind: 'pics', pics })
      i--
    } else if (l.startsWith('@@ ')) {
      const [file, name, text] = cells(l.slice(3))
      out.push({ kind: 'beside', file, name, text })
    } else if (/^(- |\d+\. )/.test(l)) {
      const mark = l.startsWith('- ') ? /^- / : /^\d+\. /
      out.push({ kind: l.startsWith('- ') ? 'ul' : 'ol', items: until((x) => !mark.test(x)).map((x) => x.replace(mark, '')) })
      i--
    } else out.push({ kind: 'p', text: l })
  }
  return out
}

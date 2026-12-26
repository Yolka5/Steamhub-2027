// Finds the English text in Steamhub's code while it is being built, and hands it to src/lib/i18n.ts,
// so pages stay written in plain English and still show in every language.
//
// What gets translated:
//   - text between JSX tags, as whole sentences: <p>Cut {n} from <b>{x}</b></p> is "Cut {0} from {1}"
//   - attributes people see or hear (ATTRS)
//   - other strings, only when src/i18n/strings.json lists them for that file. Plain strings are
//     often keys or data going to the database, so somebody has to say which ones are wording.
//
// Strings in constants at the top of a file become getters, so they follow a language change too.
import { createRequire } from 'node:module'
const t = createRequire(import.meta.url)('@babel/types')

const ATTRS = new Set(['title', 'aria-label', 'placeholder', 'alt', 'aria-description', 'aria-roledescription', 'label'])
/** Attributes that are never wording. */
const NEVER = new Set(['className', 'style', 'key', 'to', 'href', 'src', 'type', 'id', 'role', 'name', 'd', 'viewBox', 'transform', 'points', 'accept', 'pattern', 'inputMode', 'autoComplete', 'selector'])
/** Calls whose strings never show: comparing, looking up, writing to the database. */
const DATA_CALLS = new Set(['includes', 'startsWith', 'endsWith', 'indexOf', 'has', 'get', 'querySelector', 'querySelectorAll', 'closest', 'matches', 'insert', 'upsert', 'update', 'eq', 'neq', 'in', 'select', 'from', 'rpc', 'channel', 'getItem', 'setItem', 'removeItem', 'addEventListener', 'removeEventListener', 'split', 'join', 'setAttribute', 'createElement', 'invoke', 'order', 'or', 'warn', 'log', 'notify', 'tellPrevious', 'numIn', 'u', 'inEnglish'])
const DATES = new Set(['toLocaleDateString', 'toLocaleTimeString', 'toLocaleString', 'DateTimeFormat'])

const hasWords = (s) => /\p{L}{2}/u.test(s.replace(/\{\d+\}/g, ''))
export const relative = (file) => file.replace(/\\/g, '/').replace(/^.*?\/src\//, '')

/** `n === 1 ? 'part' : 'parts'` (and !== 1, > 1): which number decides, and both wordings. */
function pluralOf(node) {
  if (!t.isConditionalExpression(node)) return null
  const { test, consequent: a, alternate: b } = node
  if (!t.isBinaryExpression(test) || !t.isNumericLiteral(test.right, { value: 1 })) return null
  if (!t.isStringLiteral(a) || !t.isStringLiteral(b)) return null
  if (test.operator === '===' || test.operator === '==') return { n: test.left, one: a.value, many: b.value }
  if (test.operator === '!==' || test.operator === '>') return { n: test.left, one: b.value, many: a.value }
  return null
}

/** Text and expressions in order, as one message with {0}, {1} for the expressions. */
function message(parts) {
  let key = ''
  let one = ''
  let n = null
  const args = []
  for (const p of parts) {
    if (typeof p === 'string') {
      key += p
      one += p
      continue
    }
    const pl = pluralOf(p)
    if (pl && (!n || t.isNodesEquivalent(n, pl.n))) {
      n = pl.n
      key += pl.many
      one += pl.one
      continue
    }
    key += `{${args.length}}`
    one += `{${args.length}}`
    args.push(p)
  }
  return { key, one, n, args }
}

const under = (path, top) => !!path.find((p) => p.node === top.node)

export default function i18n(_, opts) {
  const strings = opts.strings ?? {}
  const found = opts.found
  const skipFile = opts.skip ?? (() => false)

  return {
    name: 'steamhub-i18n',
    visitor: {
      Program: {
        enter(program, state) {
          const file = relative(state.filename ?? '')
          if (skipFile(file)) return
          const listed = new Set(strings[file] ?? [])
          const used = new Set()
          const call = (name, ...args) => {
            used.add(name)
            return t.callExpression(t.identifier(`__${name}`), args.filter((a) => a !== undefined))
          }
          const line = (path) => path.node.loc?.start.line
          const note = (kind, key, path, one) => found?.push({ file, kind, key, one, line: line(path) })
          /** The call for a message: 't' gives a string, 'x' keeps elements as elements. */
          const build = (m, fn = 't') => {
            const extra = m.n ? [t.cloneNode(m.n), t.stringLiteral(m.one)] : []
            const list = m.args.length || m.n ? [t.arrayExpression(m.args)] : []
            return call(fn, t.stringLiteral(m.key), ...list, ...extra)
          }
          /** At the top of a file: read when used, not once when the file loads. */
          const place = (path, node) => {
            const top = !path.getFunctionParent() && !path.findParent((p) => p.isClassBody())
            if (!top) return void path.replaceWith(node)
            const holder = path.parentPath.isTSAsExpression() ? path.parentPath : path
            const prop = holder.parentPath
            if (prop.isObjectProperty() && holder.key === 'value') {
              const getter = t.objectMethod('get', prop.node.key, [], t.blockStatement([t.returnStatement(node)]), prop.node.computed)
              prop.replaceWith(getter)
              return
            }
            if (prop.isArrayExpression()) {
              const lazy = t.callExpression(t.identifier('__lazy'), [t.arrowFunctionExpression([], node)])
              used.add('lazy')
              path.replaceWith(lazy)
              const arr = prop
              if (!arr.node.__i18n) {
                arr.node.__i18n = true
                used.add('list')
                arr.replaceWith(t.callExpression(t.identifier('__list'), [arr.node]))
              }
              return
            }
            note('FROZEN', node.arguments[0].value, path)
            path.replaceWith(node)
          }
          const isData = (path) => {
            const p = path.parentPath
            if (p.isTSLiteralType() || p.isImportDeclaration() || p.isExportDeclaration() || p.isImport()) return true
            if (p.isBinaryExpression() && p.node.operator !== '+') return true
            if (p.isSwitchCase() || p.isTSEnumMember()) return true
            if ((p.isObjectProperty() || p.isObjectMethod()) && path.key === 'key') return true
            // { value: 'mm', label: 'Printed length' }: only the label is read by people
            if (p.isObjectProperty() && ['value', 'id', 'key', 'kind', 'type'].includes(p.node.key.name) && !/ /.test(path.node.value ?? '')) return true
            if (p.isMemberExpression()) return true
            const attr = path.findParent((q) => q.isJSXAttribute() || q.isJSXElement() || q.isFunction())
            if (attr?.isJSXAttribute() && NEVER.has(attr.node.name.name)) return true
            // The call it's handed to. In ['All', …].join(' · ') the wording is what's joined, not data.
            const c = path.findParent((q) => (q.isCallExpression() && !(q.node.callee.property?.name === 'join' && under(path, q.get('callee')))) || q.isNewExpression() || q.isFunction() || q.isJSXElement())
            if (c && (c.isCallExpression() || c.isNewExpression())) {
              const f = c.node.callee
              const name = t.isMemberExpression(f) ? f.property.name : f.name
              if (DATA_CALLS.has(name) || name === 'Set' || name === 'RegExp' || name === 'import') return true
            }
            return false
          }

          program.traverse({
            CallExpression(path) {
              const f = path.node.callee
              const [first] = path.node.arguments
              if (t.isMemberExpression(f) && DATES.has(f.property.name) && t.isStringLiteral(first, { value: 'en-GB' })) {
                path.node.arguments[0] = call('loc')
              }
              // count(n, 'piece', 'pieces'), from lib/words
              if (t.isIdentifier(f, { name: 'count' }) && path.node.arguments.length >= 2 && file !== 'lib/words.ts') {
                const [, one, many] = path.node.arguments
                const pairs = t.isStringLiteral(one) ? [[one.value, many ? many.value : `${one.value}s`]] : []
                for (const [a, b] of pairs) note('count', `{0} ${b}`, path, `{0} ${a}`)
                for (const p of path.get('arguments').slice(1)) if (p.isStringLiteral()) p.node.__i18n = true
              }
            },
            JSXElement: { exit: (path) => children(path) },
            JSXFragment: { exit: (path) => children(path) },
            JSXAttribute(path) {
              const v = path.get('value')
              if (!v.isStringLiteral() || v.node.__i18n) return
              const name = path.node.name.name
              v.node.__i18n = true
              const text = v.node.value.replace(/\s*\n\s*/g, ' ')
              if (!hasWords(text)) return
              if (NEVER.has(name)) return
              if (!ATTRS.has(name)) {
                note('prop', text, path)
                if (!listed.has(text)) return
              } else {
                if (strings['!' + file]?.includes(text)) return
                note('attr', text, path)
              }
              v.replaceWith(t.jsxExpressionContainer(call('t', t.stringLiteral(text))))
            },
            StringLiteral(path) {
              if (path.node.__i18n || path.parentPath.isJSXAttribute()) return
              if (path.parentPath.isCallExpression() && /^__/.test(path.parent.callee.name ?? '')) return
              const v = path.node.value
              if (!hasWords(v) || isData(path)) return
              const pl = path.parentPath.isConditionalExpression() ? pluralOf(path.parent) : null
              if (pl) {
                const m = { key: pl.many, one: pl.one, n: pl.n, args: [] }
                note('string', m.key, path, m.one)
                if (listed.has(m.key)) path.parentPath.replaceWith(build(m))
                else for (const x of [path.parent.consequent, path.parent.alternate]) x.__i18n = true
                return
              }
              path.node.__i18n = true
              note('string', v, path)
              if (listed.has(v)) place(path, call('t', t.stringLiteral(v)))
            },
            TemplateLiteral(path) {
              if (path.node.__i18n || path.parentPath.isTaggedTemplateExpression() || path.parentPath.isTSLiteralType?.()) return
              path.node.__i18n = true
              if (isData(path)) return
              const parts = []
              path.node.quasis.forEach((q, i) => {
                if (q.value.cooked) parts.push(q.value.cooked)
                if (path.node.expressions[i]) parts.push(path.node.expressions[i])
              })
              const m = message(parts)
              // Short units like `{0} h` have no word in them; list them to translate them.
              if (!hasWords(m.key) && !listed.has(m.key) && !opts.all?.has(m.key)) return
              note('template', m.key, path, m.n ? m.one : undefined)
              if (listed.has(m.key)) place(path, build(m))
            },
          })

          function children(path) {
            if (path.node.__i18n) return
            path.node.__i18n = true
            const raw = path.node.children
            if (!raw.some((c) => t.isJSXText(c) && hasWords(c.value))) return
            if (path.isJSXElement() && /^(style|script|code|pre)$/.test(path.node.openingElement.name.name)) return
            const kids = t.react.buildChildren(t.jsxFragment(t.jsxOpeningFragment(), t.jsxClosingFragment(), raw))
            // An icon before or after the words isn't part of the sentence
            const before = []
            const after = []
            while (kids.length > 1 && t.isJSXElement(kids[0]) && !(t.isStringLiteral(kids[1]) && /^\s/.test(kids[1].value))) before.push(kids.shift())
            while (kids.length > 1 && t.isJSXElement(kids.at(-1)) && !(t.isStringLiteral(kids.at(-2)) && /\s$/.test(kids.at(-2).value))) after.unshift(kids.pop())
            const child = (k) => (t.isJSXElement(k) || t.isJSXFragment(k) || t.isJSXExpressionContainer(k) ? k : t.jsxExpressionContainer(k))
            const parts = kids.map((k) => (t.isStringLiteral(k) ? k.value : k))
            const m = message(parts)
            const lead = m.key.match(/^\s*/)[0]
            const tail = m.key.match(/\s*$/)[0]
            const key = m.key.trim()
            if (!hasWords(key)) return
            note('text', key, path, m.n ? m.one.trim() : undefined)
            // At the top of a file elements are made once, so the words get a component that reads them.
            const node = build({ ...m, key, one: m.one.trim() }, path.getFunctionParent() ? 'x' : 'lazyText')
            const out = [t.jsxExpressionContainer(node)]
            if (lead) out.unshift(t.jsxExpressionContainer(t.stringLiteral(lead)))
            if (tail) out.push(t.jsxExpressionContainer(t.stringLiteral(tail)))
            path.node.children = [...before.map(child), ...out, ...after.map(child)]
          }

          if (used.size) {
            const names = [...used].map((n) => t.importSpecifier(t.identifier(`__${n}`), t.identifier(`__${n}`)))
            program.unshiftContainer('body', t.importDeclaration(names, t.stringLiteral('/src/lib/i18n.ts')))
          }
        },
      },
    },
  }
}

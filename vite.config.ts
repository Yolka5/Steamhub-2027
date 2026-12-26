import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin as PostcssPlugin } from 'postcss'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import i18n from './scripts/i18n/plugin.mjs'
import { isEnglish, readJson } from './scripts/i18n/files.mjs'
import { rtlStyles } from './scripts/i18n/rtl.mjs'

/** Files from public/ the app needs to open offline. Fonts and images not listed are saved on first use. */
const PUBLIC_PRECACHE = [
  '/manifest.webmanifest',
  '/favicon-64.png',
  '/logo-144.webp',
  '/logo-dark-144.webp',
  '/fonts/NightMachine.woff2',
  '/fonts/instrument-sans-latin.woff2',
  '/fonts/newsreader-latin.woff2',
]

/**
 * Writes dist/sw.js from sw/sw.js with this build's file list. The version is a hash of those
 * files, so every deploy that changes the app gives phones a new worker to install.
 */
function serviceWorker(): Plugin {
  let outDir = 'dist'
  return {
    name: 'steamhub-service-worker',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir
    },
    closeBundle() {
      // Every code file (the app, KaTeX, the video tools, the STEP reader) and KaTeX's woff2 fonts.
      // Lazy files are saved too: a tab left open across a deploy otherwise can't load them, since
      // the old file names are gone from the server. They install in the background.
      const assets = readdirSync(join(outDir, 'assets'))
        .filter((f) => /\.(js|css)$/.test(f) || /^KaTeX_.+\.woff2$/.test(f))
        .map((f) => `/assets/${f}`)
      const precache = ['/index.html', ...assets, ...PUBLIC_PRECACHE]
      const template = readFileSync('sw/sw.js', 'utf8')
      const version = createHash('sha256')
        .update(template)
        .update(precache.join('\n'))
        .update(readFileSync(join(outDir, 'index.html')))
        .digest('hex')
        .slice(0, 12)
      const sw = template.replace("'__VERSION__'", JSON.stringify(version)).replace('__PRECACHE__', JSON.stringify(precache))
      writeFileSync(join(outDir, 'sw.js'), sw)
    },
  }
}

/** The colour an old phone gets instead of a mix: the strong side, or a plain surface for a faint tint. */
function plainColour(mix: string) {
  const m = /^color-mix\(in srgb,\s*(var\([^)]*\))\s+(\d+)%,\s*(var\([^)]*\)|transparent)\)$/.exec(mix)
  if (!m) return 'var(--surface-2)'
  if (Number(m[2]) >= 50) return m[1]
  return m[3] === 'transparent' ? 'var(--surface-2)' : m[3]
}

/**
 * iPhones that stop at iOS 15 (up to the 7) don't know color-mix() or @container. A mix with a
 * var() in it can't fall back by itself: the browser keeps it, then drops the colour. So each one
 * gets a plain twin that only those phones read, and a container rule gets a screen-width twin.
 */
function oldPhones(): PostcssPlugin {
  const MIX = /color-mix\((?:[^()]|\([^()]*\))*\)/g
  return {
    postcssPlugin: 'old-phones',
    OnceExit(root, { AtRule }) {
      root.walkRules((rule) => {
        const mixed = rule.nodes.filter((n) => n.type === 'decl' && n.value.includes('color-mix('))
        if (!mixed.length) return
        const twin = rule.clone({ nodes: [] })
        for (const d of mixed) if (d.type === 'decl') twin.append(d.clone({ value: d.value.replace(MIX, plainColour) }))
        const wrap = new AtRule({ name: 'supports', params: 'not (color: color-mix(in srgb, red 50%, blue))' })
        wrap.append(twin)
        rule.after(wrap)
      })
      // dvh came with 15.4
      root.walkDecls((d) => {
        if (d.value.includes('dvh')) d.cloneBefore({ value: d.value.replace(/dvh/g, 'vh') })
      })
      root.walkAtRules('container', (at) => {
        const wrap = new AtRule({ name: 'supports', params: 'not (container-type: inline-size)' })
        wrap.append(at.clone({ name: 'media' }))
        at.after(wrap)
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  css: { postcss: { plugins: [oldPhones()] } },
  plugins: [
    // Hands the wording in the code to src/lib/i18n.ts, for the other languages. See TRANSLATIONS.md.
    react({ babel: { plugins: [[i18n, { strings: readJson('src/i18n/strings.json', {}), skip: isEnglish }]] } }),
    rtlStyles([oldPhones()]),
    serviceWorker(),
  ],
})

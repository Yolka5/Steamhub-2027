// Link previews: what may be read, and what a page says. node --experimental-strip-types scripts/beaver/link.test.mjs
import { allowed, inside, readPage } from '../../supabase/functions/link/read.ts'
let bad = 0
const ok = (n, v, more = '') => (v || bad++, console.log(`${v ? 'pass' : 'FAIL'}  ${n}${v ? '' : `  ${more}`}`))
for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '::ffff:a00:1', '64:ff9b::a00:1', '2002:a00:1::', '2001:0:1::', '2001::1']) ok(`${ip} is refused`, inside(ip))
for (const ip of ['8.8.8.8', '172.15.0.1', '172.32.0.1', '2606:4700::1111', '2001:4860:4860::8888']) ok(`${ip} is open`, !inside(ip))
for (const u of ['http://localhost/', 'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'ftp://a.com/', 'http://a.com:8080/', 'http://me:pw@a.com/', 'http://db.internal/', 'javascript:alert(1)', 'http://metadata/']) ok(`${u} is refused`, !allowed(u))
ok('a real address', allowed('https://www.team254.com/a?b=1')?.href === 'https://www.team254.com/a?b=1')
const p = readPage(`<head><!-- <meta property="og:title" content="no"> --><title> Page &amp; more </title><meta content='Team 254&#39;s "robot"' property='og:title'><meta name="description" content="Fast &amp; light"><meta property="og:image" content="/pic.png?a=1&amp;b=2"></head>`, 'https://a.com/x/')
ok('title, words and picture', p.title === `Team 254's "robot"` && p.about === 'Fast & light' && p.image === 'https://a.com/pic.png?a=1&b=2', JSON.stringify(p))
ok('only a title', readPage('<title>Just this</title>', 'https://a.com').title === 'Just this')
ok('a picture inside a network is left out', readPage('<meta property="og:image" content="http://169.254.169.254/x.png">', 'https://a.com').image === null)
const t = performance.now()
readPage('<meta '.repeat(90000), 'https://a.com')
readPage('<script>'.repeat(20000), 'https://a.com')
ok('a nasty page is still quick', performance.now() - t < 3000, `${performance.now() - t} ms`)
console.log(bad ? `${bad} to look at` : 'all good')
process.exitCode = bad ? 1 : 0

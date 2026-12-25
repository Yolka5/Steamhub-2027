const $ = (id) => document.getElementById(id)
const ask = async (m) => { const r = await chrome.runtime.sendMessage(m); if (r?.error) throw new Error(r.error); return r?.ok }
let s
async function show() {
  s = await ask({ do: 'state' })
  $('who').textContent = s.signedIn ? `Signed in${s.name ? ` as ${s.name}` : ''}. Claude's Steamhub connector has to use the same account.` : 'Sign in with the same account that Claude uses.'
  $('sign').textContent = s.signedIn ? 'Sign out' : 'Sign in'
  $('sign').className = s.signedIn ? '' : 'main'
  $('task').textContent = s.task ? 'Set up. Save again to replace it.' : 'In Claude, make a task with an API trigger, then paste its address and token here. The token stays in this browser.'
  $('copies').textContent = 'Not the design. Only names and descriptions of versions, after you say yes. ' + (s.onlyCopies ? 'For now only in documents with "copy" in their name and "extention test", until testing is done.' : 'In every document you can edit in Onshape.')
}
const run = (fn, ok) => async (e) => { e?.preventDefault?.(); $('msg').textContent = ''; try { await fn(); $('msg').textContent = ok() } catch (x) { $('msg').textContent = x.message } await show() }
$('sign').onclick = run(() => ask({ do: s.signedIn ? 'signOut' : 'signIn' }), () => (s.signedIn ? 'Signed out' : 'Signed in'))
$('form').onsubmit = run(async () => { await ask({ do: 'task', url: $('url').value, token: $('token').value.trim() }); $('token').value = '' }, () => 'Saved')
show()

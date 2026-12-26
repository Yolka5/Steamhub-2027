/** Copies text. False when the browser refused (some in-app browsers do), so nobody pastes something old. */
export async function copyText(text: string): Promise<boolean> {
  text = text.replace(/[\u2066\u2069]/g, '') // the marks ltr() puts around sizes in Hebrew
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // The old way, for browsers inside other apps. The box goes in the open pop-up: the page behind it can't be selected.
    const box = document.createElement('textarea')
    box.value = text
    box.readOnly = true
    box.style.cssText = 'position:fixed;top:0;opacity:0'
    const home = [...document.querySelectorAll('dialog[open]')].pop() ?? document.body
    const back = document.activeElement as HTMLElement | null
    home.append(box)
    box.select()
    try {
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      box.remove()
      back?.focus?.({ preventScroll: true })
    }
  }
}

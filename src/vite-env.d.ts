/// <reference types="vite/client" />

// mammoth's browser build (used for .docx meeting summaries), loaded only when a file is picked.
declare module 'mammoth/mammoth.browser.js' {
  type Read = (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }>
  const mammoth: { extractRawText: Read; convertToHtml: Read }
  export default mammoth
}

// The styles mirrored for Hebrew, made by scripts/i18n/rtl.mjs.
declare module 'virtual:steamhub-rtl' {
  const css: string
  export default css
}

/// <reference types="vite/client" />

// mammoth's browser build (used for .docx meeting summaries), loaded only when a file is picked.
declare module 'mammoth/mammoth.browser.js' {
  const mammoth: { extractRawText(input: { arrayBuffer: ArrayBuffer }): Promise<{ value: string }> }
  export default mammoth
}

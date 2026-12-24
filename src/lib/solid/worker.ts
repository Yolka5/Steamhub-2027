import { buildMesh } from './mesh'

// Unpacks a part's geometry file and builds its triangles off the main thread, so a list of parts
// keeps scrolling while their 3D pictures are made.
const post = self as unknown as Worker

self.onmessage = async (e: MessageEvent<{ id: number; blob: Blob }>) => {
  const { id, blob } = e.data
  try {
    const text = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text()
    const mesh = buildMesh(JSON.parse(text))
    if (!mesh.pos.length) throw new Error('Nothing to show')
    post.postMessage({ id, mesh }, [mesh.pos.buffer, mesh.nrm.buffer, mesh.lines.buffer])
  } catch (err) {
    post.postMessage({ id, error: err instanceof Error ? err.message : String(err) })
  }
}

import { seenRow } from './offline'
import { supabase } from './supabase'
import { KERF, type Piece } from './stock'

// Every change goes through here so it always gets a history row.

interface Who {
  userId: string
  name: string
}

async function log(pieceId: string, action: string, who: Who, details?: object) {
  await supabase.from('piece_events').insert({ piece_id: pieceId, action, by_id: who.userId, by_name: who.name, details })
}

/**
 * Takes one piece off a stack (qty above 1): it gets the next free ID, the stack keeps the rest.
 * Returns the ID to use: the same one when the piece isn't a stack.
 */
export async function takeOne(id: string, who: Who): Promise<{ id?: string; error?: string }> {
  // A single piece needs no split, so no trip to the server: that also lets it be reserved offline.
  const known = seenRow('pieces', id)
  if (known && Number(known.qty ?? 1) <= 1) return { id }
  const { data, error } = await supabase.rpc('split_piece', { src: id })
  if (error) return { error: error.message }
  const newId = (data as string) ?? id
  if (newId !== id) await log(newId, 'split', who, { from: id })
  return { id: newId }
}

/**
 * Only succeeds if the piece is still available, so two people can't take the same one. A stack
 * gives one piece, under its own ID: use the returned piece's ID, not the one passed in.
 */
export async function reservePiece(stackId: string, who: Who, forWhat: string, plannedLength: number | null, subsystemId: string | null = null) {
  const one = await takeOne(stackId, who)
  if (one.error || !one.id) return { error: one.error ?? 'Could not take one' }
  const id = one.id
  const { data, error } = await supabase
    .from('pieces')
    .update({
      status: 'reserved',
      reserved_by: who.userId,
      reserved_by_name: who.name,
      reserved_for: forWhat || null,
      planned_length: plannedLength,
      reserved_at: new Date().toISOString(),
      subsystem_id: subsystemId,
    })
    .eq('id', id)
    .eq('status', 'available')
    .select()
    .maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: 'Someone just took this piece. Pick another one.' }
  await log(id, 'reserved', who, { for: forWhat, planned_length: plannedLength })
  return { piece: data as Piece }
}

export async function releasePiece(id: string, who: Who) {
  const { data, error } = await supabase
    .from('pieces')
    .update({ status: 'available', reserved_by: null, reserved_by_name: null, reserved_for: null, planned_length: null, reserved_at: null, subsystem_id: null, prototype_id: null })
    .eq('id', id)
    .select()
    .single()
  if (error) return { error: error.message }
  await log(id, 'released', who)
  return { piece: data as Piece }
}

/** Changes who a reserved piece is for and how long it will be cut, without releasing it. */
export async function editReservation(id: string, who: Who, forWhat: string, plannedLength: number | null, subsystemId: string | null) {
  const patch = { reserved_for: forWhat || null, planned_length: plannedLength, subsystem_id: subsystemId }
  const { data, error } = await supabase.from('pieces').update(patch).eq('id', id).eq('status', 'reserved').select().maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: "This piece isn't reserved any more." }
  await log(id, 'edited', who, patch)
  return { piece: data as Piece }
}

/** From a stack, one piece comes off under its own ID and is marked used; the stack keeps the rest. */
export async function markUsed(stackId: string, who: Who) {
  const one = await takeOne(stackId, who)
  if (one.error || !one.id) return { error: one.error ?? 'Could not take one' }
  const { data, error } = await supabase.from('pieces').update({ status: 'used' }).eq('id', one.id).select().single()
  if (error) return { error: error.message }
  await log(one.id, 'used', who)
  return { piece: data as Piece }
}

/**
 * Undo for a cut or Mark used: the piece goes back to how it was, unless someone changed it since.
 * One that came off a stack goes back on it, and its own ID goes away.
 */
export async function putBack(before: Piece, after: Piece, who: Who): Promise<{ piece?: Piece; gone?: string; error?: string }> {
  if (before.id !== after.id) {
    const { data: stack } = await supabase.from('pieces').select('*').eq('id', before.id).maybeSingle()
    if (stack && stack.status === 'available') {
      const { data: gone, error } = await supabase.from('pieces').delete().eq('id', after.id).eq('status', after.status).eq('length', after.length).select('id')
      if (error) return { error: error.message }
      if (!gone?.length) return { error: `${after.id} changed since, so it stays as it is.` }
      const { data, error: e2 } = await supabase.from('pieces').update({ qty: Number(stack.qty) + 1 }).eq('id', before.id).select().single()
      if (e2) return { error: e2.message }
      await log(before.id, 'undone', who)
      return { piece: data as Piece, gone: after.id }
    }
  }
  const { data, error } = await supabase
    .from('pieces')
    .update({
      status: before.status,
      length: before.length,
      reserved_by: before.reserved_by,
      reserved_by_name: before.reserved_by_name,
      reserved_for: before.reserved_for,
      planned_length: before.planned_length,
      reserved_at: before.reserved_at,
      subsystem_id: before.subsystem_id ?? null,
      prototype_id: before.prototype_id ?? null,
    })
    .eq('id', after.id)
    .eq('status', after.status)
    .eq('length', after.length)
    .select()
    .maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: `${after.id} changed since, so it stays as it is.` }
  await log(after.id, 'undone', who)
  return { piece: data as Piece }
}

/**
 * The part is made: cut `final` mm off. Whatever is left (minus the saw kerf) goes back to
 * Available under the same ID, because nothing is ever thrown out. Only succeeds if the piece
 * still has the length the person saw, so a double tap can't cut it twice. Works on any piece,
 * reserved or not: the piece returned may have a new ID when it came off a stack.
 */
export async function cutPiece(stack: Piece, final: number, who: Who) {
  // One of a stack: it comes off under its own ID first, and that one is cut.
  const one = await takeOne(stack.id, who)
  if (one.error || !one.id) return { error: one.error ?? 'Could not take one' }
  const piece: Piece = one.id === stack.id ? stack : { ...stack, id: one.id, qty: 1 }
  const leftover = Math.round((piece.length - final - KERF) * 10) / 10
  const patch =
    leftover > 0
      ? { status: 'available', length: leftover, reserved_by: null, reserved_by_name: null, reserved_for: null, planned_length: null, reserved_at: null, subsystem_id: null, prototype_id: null }
      : { status: 'used' }
  const { data, error } = await supabase.from('pieces').update(patch).eq('id', piece.id).eq('length', piece.length).select().maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: 'This piece changed while you were cutting. Reload and try again.' }
  await log(piece.id, 'cut', who, { final, leftover: Math.max(0, leftover), for: piece.reserved_for, from: piece.length })
  return { piece: data as Piece, leftover: Math.max(0, leftover) }
}

export async function updatePiece(id: string, patch: Partial<Piece>, who: Who) {
  const { data, error } = await supabase.from('pieces').update(patch).eq('id', id).select().single()
  if (error) return { error: error.message }
  await log(id, 'edited', who, patch)
  return { piece: data as Piece }
}

/** Permanently removes a piece and its history. The UI asks twice before calling this. */
export async function deletePiece(id: string) {
  const { error } = await supabase.from('pieces').delete().eq('id', id)
  return error ? { error: error.message } : {}
}

export async function nextId(prefix: string): Promise<string> {
  const { data } = await supabase.rpc('next_piece_id', { prefix })
  return (data as string) ?? `${prefix}-001`
}

export async function addPiece(row: Partial<Piece> & { id: string }, who: Who) {
  const { data, error } = await supabase
    .from('pieces')
    .insert({ ...row, created_by_name: who.name })
    .select()
    .single()
  if (error) return { error: error.code === '23505' ? 'duplicate' : error.message }
  await log(row.id, 'added', who)
  return { piece: data as Piece }
}

/** Shrinks the photo on the phone first, so uploads are quick on workshop wifi. */
export async function uploadPhoto(id: string, file: File): Promise<{ url?: string; error?: string }> {
  const blob = await shrink(file, 1600)
  const path = `${id}-${Date.now()}.jpg`
  const { error } = await supabase.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg', upsert: true })
  if (error) return { error: error.message }
  return { url: supabase.storage.from('photos').getPublicUrl(path).data.publicUrl }
}

/** Some iPhone photos (HEIC) and odd files open only as a normal picture, or not at all. */
async function readPicture(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file)
  } catch {
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      return img
    } catch {
      throw new Error("That photo couldn't be read. Try a screenshot of it, or a JPG.")
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

export async function shrink(file: File, max: number): Promise<Blob> {
  const bmp = await readPicture(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), 'image/jpeg', 0.82))
}

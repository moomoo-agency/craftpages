import { open } from 'fs/promises'
import { inflateRawSync } from 'zlib'

/**
 * Reads a zip file (stored or deflated entries, zip64 not needed for our exports' sizes).
 * The counterpart of deploy/zip.ts, with no dependency.
 */

export interface ZipEntry {
  name: string
  size: number
  read: () => Promise<Buffer>
}

const EOCD = 0x06054b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50

export async function readZip(path: string): Promise<ZipEntry[]> {
  const file = await open(path, 'r')
  const { size } = await file.stat()
  // The end record sits in the last 22 bytes plus a comment of up to 64 KB.
  const tailSize = Math.min(size, 22 + 0xffff)
  const tail = Buffer.alloc(tailSize)
  await file.read(tail, 0, tailSize, size - tailSize)
  let eocd = -1
  for (let i = tailSize - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === EOCD) {
      eocd = i
      break
    }
  }
  if (eocd < 0) {
    await file.close()
    throw new Error('This file isn’t a zip, or it is damaged.')
  }
  const count = tail.readUInt16LE(eocd + 10)
  const dirSize = tail.readUInt32LE(eocd + 12)
  const dirOffset = tail.readUInt32LE(eocd + 16)
  if (dirOffset === 0xffffffff || count === 0xffff) {
    await file.close()
    throw new Error('This zip is too large to read (zip64).')
  }
  const dir = Buffer.alloc(dirSize)
  await file.read(dir, 0, dirSize, dirOffset)

  const entries: ZipEntry[] = []
  let at = 0
  for (let n = 0; n < count; n++) {
    if (dir.readUInt32LE(at) !== CENTRAL) throw new Error('The zip’s file list is damaged.')
    const flags = dir.readUInt16LE(at + 8)
    const method = dir.readUInt16LE(at + 10)
    const compressed = dir.readUInt32LE(at + 20)
    const uncompressed = dir.readUInt32LE(at + 24)
    const nameLength = dir.readUInt16LE(at + 28)
    const extraLength = dir.readUInt16LE(at + 30)
    const commentLength = dir.readUInt16LE(at + 32)
    const localOffset = dir.readUInt32LE(at + 42)
    const raw = dir.subarray(at + 46, at + 46 + nameLength)
    // Bit 11: UTF-8 names. PHP's ZipArchive writes UTF-8 bytes either way.
    const name = (flags & 0x800 ? raw.toString('utf8') : raw.toString('utf8')).replace(/\\/g, '/')
    at += 46 + nameLength + extraLength + commentLength
    if (name.endsWith('/')) continue
    entries.push({
      name,
      size: uncompressed,
      read: async () => {
        const header = Buffer.alloc(30)
        await file.read(header, 0, 30, localOffset)
        if (header.readUInt32LE(0) !== LOCAL) throw new Error(`The zip entry ${name} is damaged.`)
        const start = localOffset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28)
        const data = Buffer.alloc(compressed)
        await file.read(data, 0, compressed, start)
        if (method === 0) return data
        if (method === 8) return inflateRawSync(data)
        throw new Error(`The zip entry ${name} uses a compression this app can’t read.`)
      }
    })
  }
  ;(entries as ZipEntry[] & { close?: () => Promise<void> }).close = () => file.close()
  return entries
}

/** Closes the file a readZip() result keeps open. */
export async function closeZip(entries: ZipEntry[]): Promise<void> {
  await (entries as ZipEntry[] & { close?: () => Promise<void> }).close?.()
}

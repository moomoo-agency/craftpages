import { crc32, deflateRawSync } from 'zlib'

/**
 * A plain zip archive in memory (for hosts that take a site as one upload). Each file is
 * deflated, or stored when that's no smaller (images). UTF-8 names; no zip64, so up to
 * 65,535 files and 4 GB, far beyond a site a host takes in one request.
 */
export function zipFiles(files: { path: string; data: Buffer }[], at = new Date()): Buffer {
  if (files.length > 0xffff) throw new Error('Too many files for one upload (over 65,535).')
  // MS-DOS date and time, as zip keeps them.
  const time = (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1)
  const date =
    ((Math.max(at.getFullYear(), 1980) - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate()
  const locals: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const file of files) {
    const name = Buffer.from(file.path, 'utf8')
    const deflated = deflateRawSync(file.data)
    const stored = deflated.length >= file.data.length
    const body = stored ? file.data : deflated
    const crc = crc32(file.data)
    if (offset + body.length > 0xffffffff)
      throw new Error('The site is too large for one upload (over 4 GB).')

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4) // version needed
    local.writeUInt16LE(0x0800, 6) // UTF-8 names
    local.writeUInt16LE(stored ? 0 : 8, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(date, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(file.data.length, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)
    locals.push(local, name, body)

    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(20, 4) // made by
    entry.writeUInt16LE(20, 6)
    entry.writeUInt16LE(0x0800, 8)
    entry.writeUInt16LE(stored ? 0 : 8, 10)
    entry.writeUInt16LE(time, 12)
    entry.writeUInt16LE(date, 14)
    entry.writeUInt32LE(crc, 16)
    entry.writeUInt32LE(body.length, 20)
    entry.writeUInt32LE(file.data.length, 24)
    entry.writeUInt16LE(name.length, 28)
    // extra, comment, disk, internal attributes: 0
    entry.writeUInt32LE(0o100644 * 0x10000, 38) // a regular file, rw-r--r-- (no << : it would go negative)
    entry.writeUInt32LE(offset, 42)
    central.push(entry, name)

    offset += local.length + name.length + body.length
  }
  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}

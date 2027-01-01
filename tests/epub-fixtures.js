import { deflateRawSync } from 'node:zlib'

// Small synthetic ZIPs, no downloaded copyrighted or proprietary fixtures.
const crc32 = bytes => {
  let c = 0xffffffff
  for (const b of bytes) {
    c ^= b
    for (let j = 0; j < 8; j++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
  }
  return (c ^ 0xffffffff) >>> 0
}
export function fixtureZip(items = [], edits = {}) {
  let offset = 0
  const locals = [], central = []
  for (const [name, content, method = 0] of [['mimetype', 'application/epub+zip'], ...items]) {
    const n = Buffer.from(name), data = Buffer.from(content)
    const packed = method === 8 ? deflateRawSync(data) : data
    const local = Buffer.alloc(30), record = Buffer.alloc(46), crc = crc32(data)
    local.writeUInt32LE(0x04034b50)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(packed.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(n.length, 26)
    record.writeUInt32LE(0x02014b50)
    record.writeUInt16LE(method, 10)
    record.writeUInt32LE(crc, 16)
    record.writeUInt32LE(packed.length, 20)
    record.writeUInt32LE(data.length, 24)
    record.writeUInt16LE(n.length, 28)
    record.writeUInt32LE(offset, 42)
    edits[name]?.({ local, record, packed })
    locals.push(local, n, packed); central.push(record, n)
    offset += local.length + n.length + packed.length
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(central.length / 2, 8)
  end.writeUInt16LE(central.length / 2, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return new File([...locals, directory, end], 'fixture.epub')
}


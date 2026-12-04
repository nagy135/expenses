import { scrypt } from 'node:crypto'

export function derivePassword(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 40 * 1024 * 1024 }, (error, digest) => {
      if (error) reject(error)
      else resolve(digest)
    })
  })
}

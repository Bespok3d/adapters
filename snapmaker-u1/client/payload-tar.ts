// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A tar archive, written by hand: the files sent in one stream to the printer's own `tar x`. Only what
// that needs is here: regular files in the ustar layout, which busybox tar reads.

const BLOCK_SIZE = 512
const NAME_FIELD_SIZE = 100
const PREFIX_FIELD_SIZE = 155
const FILE_MODE = 0o644
const REGULAR_FILE = '0'

// Field offsets in a ustar header.
const MODE_OFFSET = 100
const OWNER_OFFSET = 108
const GROUP_OFFSET = 116
const SIZE_OFFSET = 124
const MTIME_OFFSET = 136
const CHECKSUM_OFFSET = 148
const CHECKSUM_FIELD_SIZE = 8
const TYPE_OFFSET = 156
const MAGIC_OFFSET = 257
const OWNER_NAME_OFFSET = 265
const GROUP_NAME_OFFSET = 297
const PREFIX_OFFSET = 345

const textEncoder = new TextEncoder()

// Two empty blocks close the archive. A stream cut before them reads as cut, not as complete.
export const TAR_END = new Uint8Array(BLOCK_SIZE * 2)

interface SplitPath {
  name: string
  prefix: string
}

// A path over 100 bytes goes in two fields, split at a slash: the wheel paths come close to it.
function splitPath(payloadPath: string): SplitPath {
  if (textEncoder.encode(payloadPath).length <= NAME_FIELD_SIZE) return { name: payloadPath, prefix: '' }
  const splitAt = payloadPath.indexOf('/', payloadPath.length - NAME_FIELD_SIZE - 1)
  if (splitAt <= 0 || splitAt > PREFIX_FIELD_SIZE) throw new Error(`path too long for a tar header: ${payloadPath}`)

  return { name: payloadPath.slice(splitAt + 1), prefix: payloadPath.slice(0, splitAt) }
}

function octalField(value: number, fieldSize: number): string {
  return value.toString(8).padStart(fieldSize - 1, '0')
}

function headerChecksum(header: Uint8Array): string {
  const byteSum = [...header].reduce((sum, headerByte) => sum + headerByte, 0)

  return `${octalField(byteSum, CHECKSUM_FIELD_SIZE - 1)}\0 `
}

// The modification time is the time of sending, never a fixed one: python trusts a cached .pyc whose
// source keeps its size and mtime, so a fixed time would let an edit of the same length run the old code.
function fileHeader(payloadPath: string, size: number, sentAt: number): Uint8Array {
  const header = new Uint8Array(BLOCK_SIZE)
  const { name, prefix } = splitPath(payloadPath)
  header.set(textEncoder.encode(name), 0)
  header.set(textEncoder.encode(octalField(FILE_MODE, 8)), MODE_OFFSET)
  header.set(textEncoder.encode(octalField(0, 8)), OWNER_OFFSET)
  header.set(textEncoder.encode(octalField(0, 8)), GROUP_OFFSET)
  header.set(textEncoder.encode(octalField(size, 12)), SIZE_OFFSET)
  header.set(textEncoder.encode(octalField(sentAt, 12)), MTIME_OFFSET)
  header.set(textEncoder.encode(' '.repeat(CHECKSUM_FIELD_SIZE)), CHECKSUM_OFFSET)
  header.set(textEncoder.encode(REGULAR_FILE), TYPE_OFFSET)
  header.set(textEncoder.encode('ustar\u000000'), MAGIC_OFFSET)
  header.set(textEncoder.encode('root'), OWNER_NAME_OFFSET)
  header.set(textEncoder.encode('root'), GROUP_NAME_OFFSET)
  header.set(textEncoder.encode(prefix), PREFIX_OFFSET)
  header.set(textEncoder.encode(headerChecksum(header)), CHECKSUM_OFFSET)

  return header
}

function blockPadding(size: number): Uint8Array {
  return new Uint8Array((BLOCK_SIZE - (size % BLOCK_SIZE)) % BLOCK_SIZE)
}

// Where each piece starts in the joined array, and last the joined length.
function pieceOffsets(pieces: readonly Uint8Array[]): number[] {
  return pieces.reduce((offsets, piece, index) => [...offsets, offsets[index] + piece.length], [0])
}

// The archive's pieces laid end to end in one array: the printer link takes the whole input at once.
export function joinedBytes(pieces: readonly Uint8Array[]): Uint8Array {
  const offsets = pieceOffsets(pieces)
  const joined = new Uint8Array(offsets[pieces.length])
  pieces.forEach((piece, index) => joined.set(piece, offsets[index]))

  return joined
}

// One file as it sits in the archive: its header, its bytes, and the padding to a whole block.
export function tarFileEntry(payloadPath: string, fileBytes: Uint8Array, sentAt: number): Uint8Array {
  return joinedBytes([fileHeader(payloadPath, fileBytes.length, sentAt), fileBytes, blockPadding(fileBytes.length)])
}

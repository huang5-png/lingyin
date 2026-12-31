import { describe, it, expect, beforeAll, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const state = vi.hoisted(() => ({ userData: '' }))

vi.mock('electron', () => ({
  app: { getPath: () => state.userData },
}))

let db

beforeAll(async () => {
  state.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'lingyin-db-test-'))
  db = await import('../db.js')
  await db.initDB(state.userData)
})

describe('db.addWorks', () => {
  it('adds multiple works in one batch and persists them', async () => {
    const saved = await db.addWorks([
      { id: 'w-a', title: 'A' },
      { id: 'w-b', title: 'B' },
    ])
    expect(saved.map((w) => w.id)).toEqual(['w-a', 'w-b'])
    const all = await db.getAllWorks()
    expect(all.map((w) => w.id)).toEqual(['w-a', 'w-b'])
    const onDisk = JSON.parse(fs.readFileSync(path.join(state.userData, 'db.json'), 'utf8'))
    expect(onDisk.works.map((w) => w.id)).toEqual(['w-a', 'w-b'])
    expect(onDisk.works.every((w) => typeof w.createdAt === 'number')).toBe(true)
  })

  it('skips duplicates inside the batch and existing ids', async () => {
    const saved = await db.addWorks([
      { id: 'w-a', title: 'A again' },
      { id: 'w-c', title: 'C' },
      { id: 'w-c', title: 'C again' },
    ])
    expect(saved.map((w) => w.id)).toEqual(['w-c'])
    const all = await db.getAllWorks()
    expect(all.map((w) => w.id)).toEqual(['w-a', 'w-b', 'w-c'])
    expect(all.find((w) => w.id === 'w-a').title).toBe('A')
  })

  it('ignores empty input', async () => {
    expect(await db.addWorks([])).toEqual([])
    expect(await db.addWorks(null)).toEqual([])
  })
})

describe('db favorites with online metadata', () => {
  it('persists extended online metadata fields in toggleFavorite and addFavorite', async () => {
    const info = {
      title: 'Online Test Work',
      cover: 'https://example.com/cover.jpg',
      circle: 'Test Circle',
      isOnline: true,
      onlineId: 123456,
      rjCode: 'RJ0123456',
      cvs: ['CV A', 'CV B'],
      tags: ['耳かき', 'バイノーラル'],
      rating: 4.8,
      releaseDate: '2026-01-01',
    }
    const res = await db.toggleFavorite('online_123456', info)
    expect(res.isFavorite).toBe(true)
    expect(res.favorite.onlineId).toBe(123456)
    expect(res.favorite.rjCode).toBe('RJ0123456')
    expect(res.favorite.cvs).toEqual(['CV A', 'CV B'])
    expect(res.favorite.tags).toEqual(['耳かき', 'バイノーラル'])
    expect(res.favorite.rating).toBe(4.8)
    expect(res.favorite.releaseDate).toBe('2026-01-01')

    const toggledOff = await db.toggleFavorite('online_123456')
    expect(toggledOff.isFavorite).toBe(false)

    const added = await db.addFavorite('online_123456', info)
    expect(added.rjCode).toBe('RJ0123456')
    expect(added.onlineId).toBe(123456)
  })
})

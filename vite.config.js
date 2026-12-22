import { readFileSync, writeFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { prepareSubjectSnapshots } from './build/prepare-admissions.mjs'

export default defineConfig(({ isPreview }) => {
  if (!isPreview) {
    const source = JSON.parse(readFileSync('data/normalized/admissions.json', 'utf8'))
    const snapshots = prepareSubjectSnapshots(source.records)
    // .bin 按原样传输 gzip 字节，?url 让 Vite 在生产文件名中加入内容哈希，按科类按需拉取。
    writeFileSync('src/admissions-physics.bin', snapshots.physics)
    writeFileSync('src/admissions-history.bin', snapshots.history)
  }
  return { plugins: [react()] }
})

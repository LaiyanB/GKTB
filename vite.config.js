import { readFileSync, writeFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { prepareAdmissions } from './build/prepare-admissions.mjs'

export default defineConfig(({ isPreview }) => {
  if (!isPreview) {
    const source = JSON.parse(readFileSync('data/normalized/admissions.json', 'utf8'))
    // .bin 按原样传输 gzip 字节，?url 让 Vite 在生产文件名中加入内容哈希。
    writeFileSync('src/admissions.bin', prepareAdmissions(source.records))
  }
  return { plugins: [react()] }
})

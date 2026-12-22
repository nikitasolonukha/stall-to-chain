/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' — чтобы собранную версию можно было открыть с любого пути (GitHub Pages, локальный сервер)
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    include: ['src/**/*.test.ts'],
    // долгие прогоны (600 дней сети) на занятой машине не укладываются в 5 с по умолчанию
    testTimeout: 20000,
  },
})

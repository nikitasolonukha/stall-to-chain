import { defineConfig } from 'vitest/config'
// Боты и замеры баланса: npm run bots (не входит в npm run test, печатает таблицы)
export default defineConfig({ test: { include: ['sim/**/*.sim.ts'], testTimeout: 600000 } })

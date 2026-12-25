import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'

export function createNodeTestReporter(nodeTest, category) {
  const cases = []

  const trackedTest = (name, callback) => nodeTest(name, async (context) => {
    const startedAt = performance.now()

    try {
      await callback(context)

      cases.push({
        name,
        status: 'passed',
        durationMs: Number((performance.now() - startedAt).toFixed(2)),
      })
    } catch (error) {
      cases.push({
        name,
        status: 'failed',
        durationMs: Number((performance.now() - startedAt).toFixed(2)),
        error: error?.message || String(error),
      })

      throw error
    }
  })

  const writeSummary = async () => {
    const directory = fileURLToPath(
      new URL(`../results/${category}/`, import.meta.url)
    )

    await mkdir(directory, { recursive: true })

    const timestamp = new Date().toISOString().replace(/[-:.]/g, '')
    const suffix = randomBytes(8).toString('hex')

    const file = fileURLToPath(
      new URL(`../results/${category}/node-${timestamp}-${suffix}.json`, import.meta.url)
    )

    const passed = cases.filter((item) => item.status === 'passed').length
    const failed = cases.filter((item) => item.status === 'failed').length

    const summary = {
      suite: category,
      completedAt: new Date().toISOString(),
      counts: {
        total: cases.length,
        passed,
        failed,
      },
      tests: cases,
    }

    await writeFile(file, JSON.stringify(summary, null, 2), { flag: 'wx' })
  }

  return { test: trackedTest, writeSummary }
}
#!/usr/bin/env node
// Helper multi-processo dos testes de single-instance. NÃO é spec (.test.mjs).
// argv: [mode, tmpdir]
//   hold   → adquire lock, aguarda foco, imprime eventos em stdout, solta ao fim
//   second → adquire lock; se falhar, pede foco e sai com SINGLE_INSTANCE_EXIT_CODE
import { acquireGlobalLock, requestFocusFromSecondInstance, SINGLE_INSTANCE_EXIT_CODE } from '../single-instance.mjs'

const [mode, tmpdir] = process.argv.slice(2)

if (mode === 'second') {
  const lock = await acquireGlobalLock({ tmpdir, retryCount: 2, retryMs: 50 })
  if (!lock.ok) {
    await requestFocusFromSecondInstance()
    process.exit(SINGLE_INSTANCE_EXIT_CODE)
  }
  console.log('second-acquired')
  lock.release()
  process.exit(0)
}

// hold
const lock = await acquireGlobalLock({ tmpdir })
if (!lock.ok) {
  console.log('hold-failed')
  process.exit(SINGLE_INSTANCE_EXIT_CODE)
}
lock.onFocus(() => {
  console.log('focus-received')
  lock.release()
  process.exit(0)
})
console.log('hold-acquired')
// Guarda-fence: nunca deixar o processo de hold pendurar o teste.
setTimeout(() => {
  console.log('hold-timeout')
  lock.release()
  process.exit(75)
}, 15_000)

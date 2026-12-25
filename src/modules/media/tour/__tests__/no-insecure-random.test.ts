// CodeQL js/insecure-randomness (alerta 253): ids de aria vêm de useId(), nunca de Math.random().
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('EditorTourPopover ids', () => {
  const src = readFileSync(resolve(import.meta.dirname, '../EditorTourPopover.vue'), 'utf8')
  it('não usa Math.random', () => expect(src).not.toMatch(/Math\.random/))
  it('usa useId do Vue', () => expect(src).toMatch(/useId\(\)/))
})

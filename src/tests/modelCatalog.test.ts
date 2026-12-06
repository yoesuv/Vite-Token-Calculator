import { describe, expect, it } from 'vitest'
import { toCatalogModel, validateCatalogRows, type ApiModel } from '../lib/modelCatalog'

/** A row shaped like the live API response, including the new `description`. */
const apiRow: ApiModel = {
  id: '4DYDSaAHyjdu0ktnPht5',
  name: 'stepfun/step-5',
  input: 100,
  output: 270,
  cache: 5,
  context: 1_000_000,
  max: 64_000,
  modalities: ['text', 'image', 'video'],
  cutoff: null,
  released: { _seconds: 1796058000, _nanoseconds: 0 },
  description: 'This agentic flagship delivers stronger performance.',
}

/** `description` is new and unvalidated, so feed it values the type forbids. */
const withDescription = (description: unknown) =>
  toCatalogModel({ ...apiRow, description } as unknown as ApiModel)

describe('toCatalogModel description', () => {
  it('keeps and trims a published description', () => {
    expect(withDescription('  Agentic flagship.  ').description).toBe('Agentic flagship.')
  })

  it('maps an absent description to null', () => {
    const withoutDescription = { ...apiRow }
    delete withoutDescription.description
    expect(toCatalogModel(withoutDescription).description).toBeNull()
  })

  it('maps null and blank values to null', () => {
    expect(withDescription(null).description).toBeNull()
    expect(withDescription('').description).toBeNull()
    expect(withDescription('   \n\t ').description).toBeNull()
  })

  it('maps non-string values to null instead of rendering them', () => {
    expect(withDescription(42).description).toBeNull()
    expect(withDescription({ text: 'nope' }).description).toBeNull()
  })

  it('does not reject a valid row over a malformed description', () => {
    const [row] = validateCatalogRows([{ ...apiRow, description: 42 }])
    expect(row.name).toBe('stepfun/step-5')
  })
})

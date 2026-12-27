// Reads the stylesheets from disk: Vitest strips CSS imports, so `?raw` comes back empty. Node's
// types are referenced here alone so the renderer as a whole never sees them.
/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Every z-index in the renderer comes from a --z-* token (see Layering in docs/design-system.md).
// A bare number competes with layers it can't see; the tokens keep the whole order in one place.
const here = dirname(fileURLToPath(import.meta.url))
const src = join(here, '..')
const tokens = readFileSync(join(here, 'tokens.css'), 'utf8')

function files(dir: string, extension: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return files(path, extension)
    return extension.test(entry.name) && !entry.name.endsWith('.test.ts') ? [path] : []
  })
}

function find(paths: string[], pattern: RegExp): { file: string; value: string }[] {
  return paths.flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(pattern)].map((match) => ({
      file: relative(src, file),
      value: match[1].trim()
    }))
  )
}

// A block's last declaration may leave off its semicolon, so a value ends at `;` or `}`.
const declarations = find(
  files(src, /\.css$/).filter((file) => !file.endsWith('tokens.css')),
  /z-index\s*:\s*([^;}]+)[;}]/g
)
// Inline styles: `zIndex: 'var(--z-overlay)'`, or a bare number this test should catch.
const inline = find(files(src, /\.tsx?$/), /zIndex\s*:\s*([^,}\n]+)/g).map(({ file, value }) => ({
  file,
  value: value.replace(/^(['"`])(.*)\1$/, '$2')
}))

describe('z-index', () => {
  it('is used somewhere, so this test is looking at real files', () => {
    expect(declarations.length).toBeGreaterThan(0)
  })

  it.each([...declarations, ...inline])('$file uses a z-index token ($value)', ({ value }) => {
    const token = /^var\((--z-[a-z-]+)\)$/.exec(value)?.[1]
    expect(token, `use a --z-* token, not ${value}`).toBeDefined()
    expect(tokens).toContain(`${token}:`)
  })
})

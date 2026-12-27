// Generates src/renderer/src/styles/tokens.css from design/tokens.json, the design system's
// source of truth. Run `pnpm tokens` after editing the JSON; never edit tokens.css by hand.
//
// tokens.json uses the Branches design system's format: every family is a list of
// {name, value, usage}; colors and shadows may give {light, dark} values, and a color may be an
// alias like "{gray-0}". The output matches oxfmt's formatting, so `pnpm format:check` passes
// without a reformat.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = resolve(root, 'design/tokens.json')
const target = resolve(root, 'src/renderer/src/styles/tokens.css')
const check = process.argv.includes('--check')

const tokens = JSON.parse(readFileSync(source, 'utf8'))
const themes = tokens.color.themes.map((theme) => theme.id)
const [light, dark] = themes
if (themes.length !== 2 || dark !== 'dark') {
  throw new Error(`Expected exactly two themes, light first and dark second; got ${themes}`)
}

/**
 * `{gray-0}` → `var(--gray-0)`. Numbers lose trailing zeros, units or not (0.240 → 0.24,
 * 1.50rem → 1.5rem, 1.0px → 1px), as oxfmt writes them.
 */
function css(value) {
  return String(value)
    .replace(/\{([A-Za-z0-9_.-]+)\}/g, 'var(--$1)')
    .replace(/(\d+\.\d*?)0+(?!\d)/g, '$1')
    .replace(/(\d+)\.(?=\D|$)/g, '$1')
}

/** A font stack with oxfmt's single quotes. */
function stack(value) {
  return value.replace(/"/g, "'")
}

function valueFor(token, theme) {
  if (typeof token.value === 'string') return token.value
  return token.value[theme] ?? token.value[light]
}

/** Raw scales end in a number (gray-500); everything else is semantic. */
const stem = (name) => (/-\d+$/.test(name) ? name.replace(/-\d+$/, '') : null)

const lightLines = []
const darkLines = []
let previousGroup

function block(lines) {
  if (lightLines.length) lightLines.push('')
  lightLines.push(...lines)
}

// Colors: one block per raw scale, then the semantic tokens, then the graph lanes.
for (const token of tokens.color.tokens) {
  const group = token.name.startsWith('graph-lane-') ? 'graph' : (stem(token.name) ?? 'semantic')
  if (previousGroup !== undefined && group !== previousGroup) lightLines.push('')
  previousGroup = group
  lightLines.push(`  --${token.name}: ${css(valueFor(token, light))};`)
  if (typeof token.value !== 'string' && valueFor(token, dark) !== valueFor(token, light)) {
    darkLines.push(`    --${token.name}: ${css(valueFor(token, dark))};`)
  }
}

const list = (family) =>
  (tokens[family]?.tokens ?? []).map((t) => `  --${t.name}: ${css(t.value)};`)

block(
  (tokens.shadow?.tokens ?? []).map((t) => {
    if (typeof t.value !== 'string' && valueFor(t, dark) !== valueFor(t, light)) {
      darkLines.push(`    --${t.name}: ${css(valueFor(t, dark))};`)
    }
    return `  --${t.name}: ${css(valueFor(t, light))};`
  })
)

const families = Object.entries(tokens.type.families)
block(families.map(([key, value]) => `  --font-${key}: ${stack(value)};`))
block(list('fontWeight'))

// Type styles: the UI group gives --font-size-<name> and --line-height-<name>; the diff style
// keeps the app's existing names.
const styles = tokens.type.groups.flatMap((group) => group.styles)
const sizeName = (style) => (style.name === 'diff' ? 'diff-font-size' : `font-size-${style.name}`)
const leadingName = (style) =>
  style.name === 'diff' ? 'diff-line-height' : `line-height-${style.name}`
const order = ['2xs', 'xs', 'sm', 'md', 'lg', 'xl', 'diff']
styles.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))
block(styles.map((s) => `  --${sizeName(s)}: ${s.fontSize};`))
block(styles.map((s) => `  --${leadingName(s)}: ${s.lineHeight};`))

block(list('radius'))
block(list('spacing'))
block(list('zIndex'))

const output = `/* Generated from design/tokens.json by scripts/build-tokens.mjs. Do not edit: change the JSON
   and run \`pnpm tokens\`. Raw scales (gray, brand, red, green, amber, blue) are paint; components
   use only the semantic tokens below them. */

:root {
${lightLines.join('\n')}
}

@media (prefers-color-scheme: dark) {
  :root {
${darkLines.join('\n')}
  }
}
`

if (check) {
  if (readFileSync(target, 'utf8') !== output) {
    console.error('tokens.css is out of date with design/tokens.json. Run `pnpm tokens`.')
    process.exit(1)
  }
  console.log('tokens.css is up to date.')
} else {
  writeFileSync(target, output)
  console.log('Wrote src/renderer/src/styles/tokens.css')
}

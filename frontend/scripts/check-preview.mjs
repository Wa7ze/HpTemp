// Build guard: the login-page preview must show exactly the pages production has.
// Fails `npm run build` (and so the Netlify deploy) when they could drift apart.
import { readFileSync, readdirSync } from 'node:fs'

const src = new URL('../src/', import.meta.url)
const read = p => readFileSync(new URL(p, src), 'utf8')
const problems = []

// 1. Every page file (except Login) is in the shared list
const registry = read('lib/pages.ts')
for (const file of readdirSync(new URL('pages/', src))) {
  const name = file.replace(/\.tsx$/, '')
  if (!file.endsWith('.tsx') || name === 'Login') continue
  if (!registry.includes(`import('../pages/${name}')`))
    problems.push(`src/pages/${file} is not in src/lib/pages.ts (PAGES), so it would be missing from the app and the preview`)
}

// 2. Production and preview both build their routes from that list, and nothing else
for (const [file, allowed] of [['App.tsx', ['Login']], ['demo/DemoPreview.tsx', []]]) {
  const code = read(file)
  if (!code.includes('PAGES.map(')) problems.push(`src/${file} must build its routes from PAGES (src/lib/pages.ts)`)
  for (const m of code.matchAll(/pages\/(\w+)['"]/g))
    if (!allowed.includes(m[1])) problems.push(`src/${file} imports pages/${m[1]} directly; add it to PAGES instead`)
}

if (problems.length) {
  console.error('\n✗ Preview/production page check failed:\n' + problems.map(p => '  - ' + p).join('\n') + '\n')
  process.exit(1)
}
console.log('✓ Preview shows the same pages as production')

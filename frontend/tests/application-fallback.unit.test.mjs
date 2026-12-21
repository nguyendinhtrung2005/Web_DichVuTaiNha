import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'

const require = createRequire(import.meta.url), ts = require('typescript'), React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const root = new URL('../', import.meta.url)
function source(file, resolve = require) {
  const module = { exports: {} }
  const code = ts.transpileModule(readFileSync(new URL(file, root), 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText
  vm.runInNewContext(code, { module, exports: module.exports, require: resolve, URL }, { timeout: 2000 })
  return module.exports
}
const fallback = source('packages/ui/src/components/shared/application-fallback.tsx', id => id === 'next/link'
  ? { __esModule: true, default: ({ href, ...props }) => React.createElement('a', { href, ...props }) } : require(id))

test('error fallback never reads or exposes arbitrary error details and retry remains usable', () => {
  let retries = 0
  const error = new Proxy({}, { get() { throw Error('Error properties must remain unread') } })
  const element = fallback.ApplicationError({ error, retry: () => retries++ })
  const html = renderToStaticMarkup(element)
  assert.match(html, /role="alert"/)
  assert.match(html, /href="\/"/)
  assert.doesNotMatch(html, /Error properties|stack|credential|password/)
  const find = node => {
    if (!React.isValidElement(node)) return null
    if (node.type === 'button') return node
    for (const child of React.Children.toArray(node.props.children)) { const match = find(child); if (match) return match }
    return null
  }
  const button = find(element)
  assert.ok(button)
  button.props.onClick()
  assert.equal(retries, 1)
})

test('global error and 404 fallbacks render Vietnamese recovery without disclosing server errors', () => {
  const html = renderToStaticMarkup(React.createElement(fallback.ApplicationGlobalError, {
    error: new Error('UNIT_PRIVATE_SERVER_DETAIL'), retry() {},
  }))
  assert.match(html, /<html lang="vi">/)
  assert.doesNotMatch(html, /UNIT_PRIVATE_SERVER_DETAIL/)
  assert.match(renderToStaticMarkup(React.createElement(fallback.ApplicationNotFound)), /Không tìm thấy trang/)
})

for (const area of ['customer', 'admin', 'staff']) test(area + ' catch-all rejects invalid routes before page configuration', async () => {
  class MissingRoute extends Error { constructor() { super('NOT_FOUND'); this.status = 404 } }
  const policy = source('packages/ui/src/components/shared/route-policy.ts')
  let configurations = 0
  const resolve = id => {
    if (id === 'next/navigation') return { notFound() { throw new MissingRoute() } }
    if (id === '@/portal') return { Portal() { return null } }
    if (id === '@/components/staff/staff-auth-portal') return { StaffAuthPortal() { return null } }
    if (id === '@/components/shared/route-policy') return policy
    if (id === '@/components/staff/staff-route-policy') return source('packages/ui/src/components/staff/staff-route-policy.ts', resolve)
    if (id.includes('/lib/server/')) return new Proxy({}, { get: () => () => { configurations++; return false } })
    return require(id)
  }
  const { default: Page } = source('apps/' + area + '/app/[[...slug]]/page.tsx', resolve)
  for (const slug of [['unknown-route'], ['don', '123', 'extra'], ['..'], ['dich-vu', 'unexpected', 'extra']]) {
    await assert.rejects(Page({ params: Promise.resolve({ slug }) }), error => error.status === 404)
  }
  assert.equal(configurations, 0)
  assert.ok(await Page({ params: Promise.resolve({ slug: [] }) }))
})

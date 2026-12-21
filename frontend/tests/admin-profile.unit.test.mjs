import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'

const require = createRequire(import.meta.url), ts = require('typescript'), React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

test('API Admin profile is read-only and never submits a Customer mutation or advertises a saved profile', () => {
  const module = { exports: {} }
  let writes = 0
  const user = { id: '17', role: 'admin', name: 'Synthetic Admin', email: 'admin@example.invalid', phone: 'TEST-ADMIN', code: 'AD17' }
  const code = ts.transpileModule(readFileSync(new URL('../packages/ui/src/manage.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText
  vm.runInNewContext(code, { module, exports: module.exports, require(id) {
    if (id === 'react' || id === 'react/jsx-runtime') return require(id)
    if (id === '@/lib/env') return { PORTAL_API_ENABLED: true }
    if (id === '@/components/customer/account-service') return { saveCustomerProfile() { writes++; throw Error('Customer mutation must not run for Admin') } }
    if (id === './common') return {
      useData: () => ({ user }),
      Heading: ({ title }) => React.createElement('h1', null, title),
      Panel: ({ children }) => React.createElement('section', null, children),
    }
    return {}
  } }, { timeout: 2000 })
  const html = renderToStaticMarkup(React.createElement(module.exports.Profile))
  assert.match(html, /Synthetic Admin/)
  assert.match(html, /chưa khả dụng/)
  assert.doesNotMatch(html, /<form|<input|<button|Đã lưu/)
  assert.equal(writes, 0)
})

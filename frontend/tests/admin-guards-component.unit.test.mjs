// Real component interactions with React/HTTP doubles; no browser or database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
const ts = createRequire(import.meta.url)('typescript')
function* walk(node) { if (Array.isArray(node)) { for (const child of node) yield* walk(child); return } if (!node?.props) return; yield node; yield* walk(node.props.children) }
function screen(file, entry, dependencies, props = {}) {
  const slots = [], effects = [], module = { exports: {} }, components = new Proxy({}, { get: (_, name) => String(name) })
  let index = 0, tree, queued = false
  const equal = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
  const schedule = () => { if (!queued) { queued = true; queueMicrotask(() => { queued = false; render() }) } }
  const hooks = {
    useState(initial) { const n = index++; slots[n] ??= { value: typeof initial === 'function' ? initial() : initial }; return [slots[n].value, next => { const value = typeof next === 'function' ? next(slots[n].value) : next; if (!Object.is(value, slots[n].value)) { slots[n].value = value; schedule() } }] },
    useRef(initial) { return slots[index++] ??= { current: initial } },
    useEffect(fn, deps) { const n = index++, old = slots[n]; if (!old || !equal(old.deps, deps)) { slots[n] = { deps, cleanup: old?.cleanup }; effects.push(() => { slots[n].cleanup?.(); slots[n].cleanup = fn() }) } },
  }
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../packages/ui/src/components/admin/' + file, import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    module, exports: module.exports, AbortController, URLSearchParams, require(name) {
      if (name === 'react') return hooks
      if (name === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) }
      if (name === '../../common') return { useData: () => ({ role: 'admin', user: { id: 'synthetic-admin', role: 'admin', status: 'active' } }) }
      if (name in dependencies) return dependencies[name]
      return components
    }, sessionStorage: {},
  })
  function render() { index = 0; tree = module.exports[entry](props); while (effects.length) effects.shift()() }
  render()
  return { nodes: () => [...walk(tree)], async flush() { await new Promise(setImmediate) }, unmount() { for (const slot of slots) slot?.cleanup?.() } }
}
test('invalid Admin ledger date range shows an error and issues no capabilities or ledger request', async () => {
  let reads = 0
  const s = screen('admin-payment-ledger.tsx', 'AdminPaymentLedger', {
    '@/lib/api-client': { apiRequest: async () => { reads++; return { items: [], total: 0 } } },
    '@/lib/payment-ledger': { ledgerMethodLabel: {}, ledgerStatusLabel: {}, parseLedgerPayment() {}, paymentError: String, getPaymentCapabilities: async () => { reads++; return { schemaReady: true, enabled: false } } },
  })
  await s.flush()
  s.nodes().filter(n => n.type === 'Input' && n.props.type === 'date')[0].props.onChange({ target: { value: '2026-12-23' } }); await s.flush()
  const before = reads
  s.nodes().filter(n => n.type === 'Input' && n.props.type === 'date')[1].props.onChange({ target: { value: '2026-12-22' } }); await s.flush()
  assert.equal(reads, before)
  assert.equal(s.nodes().find(n => n.props.role === 'alert')?.props.children, 'Ngày kết thúc phải sau ngày bắt đầu.')
  s.unmount()
})
test('unreadable Admin pending storage keeps mutation capabilities closed', async () => {
  let writes = 0
  const s = screen('admin-directory-actions.tsx', 'AdminDirectoryActions', {
    './admin-mutations-api': { loadWriteCapabilities: async () => ({ enabled: true, create: true }), loadMutationOptions: async () => ({}), submitAdminMutation: async () => { writes++ } },
    './admin-command-state': { readPendingAdminCommand() { throw Error('SYNTHETIC_STORAGE_UNAVAILABLE') } },
    './admin-mutation-form': { adminDraft: () => ({}) },
  }, { kind: 'accounts', selected: null, onClose() {}, onDone() {} })
  await s.flush()
  assert.equal(s.nodes().find(n => n.type === 'Button' && n.props.children === 'Tạo tài khoản')?.props.disabled, true)
  assert.ok(s.nodes().some(n => n.props.role === 'alert'))
  assert.equal(writes, 0)
  s.unmount()
})

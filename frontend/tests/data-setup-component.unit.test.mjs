// Component interaction with synthetic browser storage; no database or seed operator.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'

const ts = createRequire(import.meta.url)('typescript')
const walk = function* (node) {
  if (Array.isArray(node)) { for (const child of node) yield* walk(child); return }
  if (!node?.props) return
  yield node
  yield* walk(node.props.children)
}
function screen({ invalidReadBack = false } = {}) {
  const slots = [], module = { exports: {} }, jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) }
  const state = { users: [], services: [], orders: [], payments: [], reviews: [], session: null }
  let tree, index = 0, writes = 0, current = { status: 'missing', raw: null }
  const render = () => { index = 0; tree = module.exports.DataManagement({ setup: true }) }
  const hooks = {
    useState(initial) { const n = index++; slots[n] ??= { value: typeof initial === 'function' ? initial() : initial }; return [slots[n].value, next => { slots[n].value = typeof next === 'function' ? next(slots[n].value) : next; queueMicrotask(render) }] },
    useRef(initial) { return slots[index++] ??= { current: initial } },
    useMemo(fn) { index++; return fn() },
  }
  const storage = {
    readUnifiedEnvelope: () => current,
    async initializeUnifiedData(value, provenance, options) { writes++; assert.equal(options.expectedRaw, null); assert.equal(value, state); assert.equal(provenance.length, 1); current = { status: 'ready', raw: 'synthetic-new-snapshot', envelope: { revision: invalidReadBack ? 2 : 1 } }; return { ok: true, revision: 1 } },
  }
  const migration = { previewMigration: () => ({ state, counts: {}, conflicts: [], issues: [], unresolved: 0, duplicateCount: 0 }), snapshotChecksum: async () => 'synthetic-unit-checksum' }
  const source = readFileSync(new URL('../packages/ui/src/components/shared/data-setup.tsx', import.meta.url), 'utf8')
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    module, exports: module.exports, requestAnimationFrame: fn => fn(), window: { location: { origin: 'https://synthetic.example.invalid' } },
    require(name) {
      if (name === 'react') return hooks
      if (name === 'react/jsx-runtime') return jsx
      if (name === './use-browser-snapshot') return { useBrowserSnapshot: read => ({ ready: true, value: read(), error: '' }) }
      if (name === '@/lib/unified-storage') return storage
      if (name === '@/lib/data-migration') return migration
      if (name === '@/lib/mock-data') return { createSeedState: () => state }
      if (name === '@/lib/store') return { useCurrentUser: () => ({ id: 'synthetic-admin', role: 'admin', status: 'active' }), useDataStatus: () => ({ dirty: false, revision: 0 }) }
      if (name.includes('ui/button')) return { Button: 'Button' }
      if (name.includes('admin-dialog')) return { AdminDialog: 'Dialog' }
      return {}
    },
  })
  render()
  return {
    nodes: () => [...walk(tree)], get writes() { return writes },
    button: text => [...walk(tree)].find(n => n.type === 'Button' && n.props.children === text),
    async flush() { await new Promise(setImmediate) },
  }
}
for (const invalidReadBack of [false, true]) test('data import ' + (invalidReadBack ? 'retains preview when committed read-back is unverified' : 'closes confirmation and clears preview only after verified storage ACK'), async () => {
  const s = screen({ invalidReadBack })
  assert.equal(s.writes, 0)
  await s.button('Xem dữ liệu có sẵn của dự án').props.onClick(); await s.flush()
  s.nodes().find(n => n.type === 'Button' && Array.isArray(n.props.children) && n.props.children.includes('Xem xác nhận nhập dữ liệu')).props.onClick(); await s.flush()
  s.nodes().find(n => n.props.name === 'migration-approved').props.onChange({ target: { checked: true } }); await s.flush()
  await s.nodes().find(n => n.type === 'Dialog').props.submit({ preventDefault() {} }); await s.flush()
  assert.equal(s.writes, 1)
  assert.equal(s.nodes().some(n => n.type === 'Dialog'), invalidReadBack)
  assert.equal(Boolean(s.button('Bắt đầu xem lại')), invalidReadBack)
  assert.equal(s.nodes().some(n => n.props.role === 'alert'), invalidReadBack)
})

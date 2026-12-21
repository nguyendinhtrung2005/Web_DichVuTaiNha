// Real component handlers with deterministic React/HTTP doubles; no payment, browser or MySQL write.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'

const ts = createRequire(import.meta.url)('typescript')
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
function* walk(node) {
  if (Array.isArray(node)) { for (const child of node) yield* walk(child); return }
  if (!node?.props) return
  yield node
  yield* walk(node.props.children)
}
function screen() {
  const slots = [], effects = [], writes = []
  let index = 0, tree, queued = false, mounted = true, afterUnmount = 0, actor = '21', reads = 0
  const equal = (a, b) => a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]))
  const schedule = () => { if (mounted && !queued) { queued = true; queueMicrotask(() => { queued = false; if (mounted) render() }) } }
  const hooks = {
    useState(initial) { const n = index++; slots[n] ??= { value: typeof initial === 'function' ? initial() : initial }; return [slots[n].value, next => { if (!mounted) { afterUnmount++; return } const value = typeof next === 'function' ? next(slots[n].value) : next; if (!Object.is(value, slots[n].value)) { slots[n].value = value; schedule() } }] },
    useRef(initial) { const n = index++; return slots[n] ??= { current: initial } },
    useCallback(callback, dependencies) { const n = index++; if (!slots[n] || !equal(slots[n].dependencies, dependencies)) slots[n] = { callback, dependencies }; return slots[n].callback },
    useEffect(callback, dependencies) { const n = index++, prior = slots[n]; if (!prior || !equal(prior.dependencies, dependencies)) { slots[n] = { dependencies, cleanup: prior?.cleanup }; effects.push(() => { slots[n].cleanup?.(); slots[n].cleanup = callback() }) } },
  }
  const api = {
    getPaymentCapabilities: async () => ({ enabled: true, schemaReady: true, methods: { cash: { enabled: true }, transfer: { enabled: true }, vnpay: { enabled: false } } }),
    readOrderPayment: async () => { reads++; return null },
    initiatePayment(kind, id, method, key) { const pending = deferred(); writes.push({ kind, id, method, key, ...pending }); return pending.promise },
    paymentError: () => 'UNIT_UNKNOWN_OUTCOME',
  }
  const module = { exports: {} }
  const code = ts.transpileModule(readFileSync(new URL('../packages/ui/src/components/customer/payment-ledger-panel.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText
  vm.runInNewContext(code, { module, exports: module.exports, AbortController, crypto: { randomUUID: () => 'a7bf37e5-284a-4216-8d63-3d6e4bf30001' }, require(id) {
    if (id === 'react') return hooks
    if (id === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) }
    if (id === '../../common') return { useData: () => ({ user: { id: actor } }) }
    if (id === '@/lib/payment-ledger') return api
    if (id === '../ui/button') return { Button: 'Button' }
    if (id === '../shared/area-routes') return { AreaLink: 'Link' }
    if (id === '../shared/use-browser-snapshot') return {}
    throw Error('UNEXPECTED_UNIT_MODULE')
  } }, { timeout: 2000 })
  function render() { index = 0; tree = module.exports.PaymentLedgerPanel({ kind: 'booking', id: '51' }); while (effects.length) effects.shift()() }
  render()
  return {
    writes, get reads() { return reads }, get afterUnmount() { return afterUnmount },
    button(label) { return [...walk(tree)].find(node => node.type === 'Button' && node.props.children === label) },
    select() { return [...walk(tree)].find(node => node.type === 'select') },
    receipt() { return [...walk(tree)].find(node => node.type?.name === 'PaymentReceipt') },
    async flush() { await new Promise(setImmediate); await new Promise(setImmediate) },
    async account(id) { actor = id; render(); await this.flush() },
    unmount() { for (const slot of slots) slot?.cleanup?.(); mounted = false },
  }
}

test('unknown payment result survives a read refresh and retries only the same method/key on explicit click', async () => {
  const s = screen(); await s.flush()
  const submit = s.button('Lưu phương thức').props.onClick
  submit(); submit(); await s.flush()
  assert.equal(s.writes.length, 1)
  s.writes[0].reject(Error('UNIT_LOST_ACK')); await s.flush()
  assert.equal(s.select().props.disabled, true)
  s.button('Tải lại trạng thái').props.onClick(); await s.flush()
  assert.equal(s.reads, 2)
  assert.equal(s.writes.length, 1)
  assert.equal(s.select().props.disabled, true)
  s.button('Lưu phương thức').props.onClick(); await s.flush()
  assert.equal(s.writes.length, 2)
  assert.deepEqual(s.writes.map(({ kind, id, method, key }) => ({ kind, id, method, key })), Array(2).fill({ kind: 'booking', id: '51', method: 'cash', key: s.writes[0].key }))
  s.unmount()
  s.writes[1].reject(Error('UNIT_LATE_ACK')); await s.flush()
  assert.equal(s.afterUnmount, 0)
})

test('late payment acknowledgement cannot populate a different account or trigger another mutation', async () => {
  const s = screen(); await s.flush()
  s.button('Lưu phương thức').props.onClick(); await s.flush()
  await s.account('22')
  s.writes[0].resolve({ payment: { id: 'UNIT_OLD_ACCOUNT', method: 'CASH', status: 'UNPAID' } }); await s.flush()
  assert.equal(s.receipt(), undefined)
  assert.equal(s.writes.length, 1)
  s.unmount()
})

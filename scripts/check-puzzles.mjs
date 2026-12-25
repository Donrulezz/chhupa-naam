// Checks the puzzle rules on a backend, as a signed-out visitor.
//   AMPLIFY_BACKEND_URL=... AMPLIFY_BACKEND_PUBLISHABLE_KEY=... node scripts/check-puzzles.mjs
// It leaves one test puzzle (the name TESTNAAM) behind, so don't run it against production.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClientFromEnv } from '@aws-amplifygen3/backend-client-js'

const db = createClientFromEnv()
const rpc = async (fn, args) => {
  const { data, error } = await db.rpc(fn, args)
  if (error) throw Object.assign(new Error(`${fn}: ${error.code} ${error.message}`), { code: error.code })
  return data
}
const step = async (what, run) => { await run(); console.log('ok  ', what) }

const hand = { j: Array(40).fill(400), r: Array(20).fill(50), w: [512, 160, 0] }
const good = { p_name: 'TESTNAAM', p_petals: 'TESTNAAM....', p_seed: 7, p_decoys: false, p_hand: hand }
const a = randomUUID(), b = randomUUID()
let code

await step('a puzzle gets an 8-character code', async () => { code = await rpc('create_puzzle', good); assert.match(code, /^[2-9a-hjkmnp-z]{8}$/) })
await step('bad names, petals, seeds and hands are refused', async () => {
  for (const bad of [{ p_name: 'meera' }, { p_name: '<b>' }, { p_petals: 'ABC' }, { p_seed: -1 }, { p_hand: {} }, { p_hand: { j: [], r: 'x' } }, { p_hand: { ...hand, x: 'y'.repeat(2000) } }])
    await assert.rejects(rpc('create_puzzle', { ...good, ...bad }), JSON.stringify(bad).slice(0, 60))
})
await step('opening it does not give the name away', async () => {
  const p = await rpc('open_puzzle', { p_code: code, p_visitor: a })
  assert.equal(p.name, null); assert.equal(p.letters, 8); assert.equal(p.opens, 1); assert.equal(p.solves, 0)
})
await step('the same visitor counts once', async () => assert.equal((await rpc('open_puzzle', { p_code: code, p_visitor: a })).opens, 1))
await step('an unknown code opens nothing', async () => assert.equal(await rpc('open_puzzle', { p_code: 'zzzzzzzz', p_visitor: a }), null))
await step('a wrong guess says no more than "wrong"', async () => {
  const r = await rpc('guess_name', { p_code: code, p_guess: 'RIYA', p_visitor: a })
  assert.equal(r.correct, false); assert.equal(r.name, null); assert.equal(r.tries, 1)
})
await step('the name is not shown before two tries', async () => assert.equal(await rpc('reveal_name', { p_code: code, p_visitor: a }), null))
await step('a right guess counts, whatever its case or spacing', async () => {
  const r = await rpc('guess_name', { p_code: code, p_guess: ' test naam ', p_visitor: a })
  assert.equal(r.correct, true); assert.equal(r.name, 'TESTNAAM'); assert.equal(r.solves, 1); assert.ok(r.seconds >= 1); assert.equal(r.best_seconds, r.seconds)
})
await step('finding it twice counts once', async () => assert.equal((await rpc('guess_name', { p_code: code, p_guess: 'TESTNAAM', p_visitor: a })).solves, 1))
await step('giving up after two tries shows the name and is not a find', async () => {
  assert.equal((await rpc('open_puzzle', { p_code: code, p_visitor: b })).opens, 2)
  for (const g of ['ONE', 'TWO']) await rpc('guess_name', { p_code: code, p_guess: g, p_visitor: b })
  assert.equal(await rpc('reveal_name', { p_code: code, p_visitor: b }), 'TESTNAAM')
  assert.equal((await rpc('guess_name', { p_code: code, p_guess: 'TESTNAAM', p_visitor: b })).solves, 1)
})
await step('signed-out visitors cannot read or change the tables', async () => {
  for (const t of ['puzzles', 'puzzle_visits']) {
    assert.equal((await db.from(t).select('*')).error?.code, '42501')
    assert.ok((await db.from(t).delete().eq('code', code)).error)
  }
  assert.ok((await db.from('puzzles').insert({ code: 'x', name: 'A' })).error)
})
console.log('All good. Test puzzle:', code)

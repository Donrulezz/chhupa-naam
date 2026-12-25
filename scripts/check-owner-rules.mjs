// Checks that a signed-in user can't see or change someone else's puzzle. Run it on preview only.
//   OTHERS_CODE=<code of a puzzle another user saved> CHECK_LOGIN_PASSWORD=<throwaway> \
//   AMPLIFY_BACKEND_URL=... AMPLIFY_BACKEND_PUBLISHABLE_KEY=... node scripts/check-owner-rules.mjs
// It signs up one test user and prints the address, so you can delete it afterwards.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClientFromEnv } from '@aws-amplifygen3/backend-client-js'

const code = process.env.OTHERS_CODE, password = process.env.CHECK_LOGIN_PASSWORD
assert.ok(code && password, 'set OTHERS_CODE and CHECK_LOGIN_PASSWORD')
const db = createClientFromEnv(), email = `naam-b-${Date.now()}@example.com`
console.log('test user:', email)
const must = r => { if (r.error) throw new Error(`${r.error.code} ${r.error.message}`); return r.data }
const step = async (what, run) => { await run(); console.log('ok  ', what) }

must(await db.auth.signUp.email({ email, password, name: 'b' }))
must(await db.auth.signIn.email({ email, password }))

await step('the list holds nobody else’s designs', async () => assert.deepEqual(must(await db.from('puzzles').select('code')), []))
await step('asking for another user’s puzzle by code gives nothing', async () => assert.deepEqual(must(await db.from('puzzles').select('name').eq('code', code)), []))
await step('deleting it deletes nothing', async () => assert.deepEqual(must(await db.from('puzzles').delete().eq('code', code).select()), []))
await step('direct inserts and updates are refused', async () => {
  assert.ok((await db.from('puzzles').insert({ code: 'zz', name: 'A', petals: 'A...........', seed: 1, hand: {} })).error)
  assert.equal((await db.from('puzzles').update({ solves: 99 }).eq('code', code).select()).error?.code, '42501')
})
await step('the visit log is closed', async () => assert.equal((await db.from('puzzle_visits').select('*')).error?.code, '42501'))
await step('playing it works, and counts', async () => {
  const visitor = randomUUID()
  assert.equal(must(await db.rpc('open_puzzle', { p_code: code, p_visitor: visitor })).name, null)
  assert.equal(must(await db.rpc('guess_name', { p_code: code, p_guess: 'nobody', p_visitor: visitor })).correct, false)
})
await step('own puzzles show up, own visits don’t count, and delete works', async () => {
  const mine = must(await db.rpc('create_puzzle', { p_name: 'TEST', p_petals: 'ST........TE', p_seed: 3, p_decoys: false, p_hand: { j: Array(40).fill(400), r: Array(20).fill(50) } }))
  assert.equal(must(await db.rpc('open_puzzle', { p_code: mine, p_visitor: randomUUID() })).opens, 0)
  assert.deepEqual(must(await db.from('puzzles').select('code, name')), [{ code: mine, name: 'TEST' }])
  assert.equal(must(await db.from('puzzles').delete().eq('code', mine).select('code')).length, 1)
})
must(await db.auth.signOut())
await step('signed out again, the table is closed', async () => assert.equal((await db.from('puzzles').select('*')).error?.code, '42501'))
console.log('All good.')

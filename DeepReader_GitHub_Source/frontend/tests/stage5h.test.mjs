import test from 'node:test'
import assert from 'node:assert/strict'
import { getNotes, streamAI } from '../src/api.js'

test('non-JSON backend errors preserve status', async () => {
  globalThis.fetch = async () => new Response('Bad gateway', {status:502})
  await assert.rejects(getNotes(), e=>e.status===502 && /502/.test(e.message))
})
test('invalid successful response is rejected', async () => {
  globalThis.fetch = async () => new Response('<html>')
  await assert.rejects(getNotes(), /Invalid response/)
})
test('stream preserves non-JSON error status', async () => {
  globalThis.fetch = async () => new Response('expired', {status:404})
  await assert.rejects(streamAI('explain',{},undefined,()=>{}), e=>e.status===404)
})
test('stream rejects incomplete answer', async () => {
  globalThis.fetch = async () => new Response('{"type":"partial","answer":"abc"}\n')
  await assert.rejects(streamAI('explain',{},undefined,()=>{}), /before completion/)
})
test('stream decodes multilingual chunks and final answer', async () => {
  const bytes = new TextEncoder().encode('{"type":"partial","answer":"中文"}\n{"type":"done","answer":"中文"}\n')
  globalThis.fetch = async () => new Response(new ReadableStream({start(c){for(const byte of bytes)c.enqueue(Uint8Array.of(byte));c.close()}}))
  const events=[]
  assert.equal(await streamAI('explain',{},undefined,e=>events.push(e)), '中文')
  assert.equal(events[0].answer,'中文')
})

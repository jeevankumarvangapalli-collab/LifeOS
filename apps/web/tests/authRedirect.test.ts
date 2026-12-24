import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AUTH_CALLBACK_PATH,
  buildAuthCallbackUrl,
  sanitizeRedirectPath,
} from '../src/services/authRedirect.ts'

test('buildAuthCallbackUrl supports local dev and production HTTPS origins dynamically', () => {
  assert.equal(AUTH_CALLBACK_PATH, '/auth/callback')
  assert.equal(
    buildAuthCallbackUrl('http://localhost:5173'),
    'http://localhost:5173/auth/callback',
  )
  assert.equal(
    buildAuthCallbackUrl('http://127.0.0.1:5173'),
    'http://127.0.0.1:5173/auth/callback',
  )
  assert.equal(
    buildAuthCallbackUrl('https://lifeos.vercel.app'),
    'https://lifeos.vercel.app/auth/callback',
  )
  assert.equal(
    buildAuthCallbackUrl('https://lifeos.vercel.app/'),
    'https://lifeos.vercel.app/auth/callback',
  )
  assert.equal(
    buildAuthCallbackUrl('https://lifeos.example.com/login?next=/tasks#frag'),
    'https://lifeos.example.com/auth/callback',
  )
  assert.equal(
    buildAuthCallbackUrl('https://preview-abc.vercel.app').includes('localhost:3000'),
    false,
  )
})

test('buildAuthCallbackUrl rejects empty, invalid, or non-HTTP(S) origins', () => {
  for (const invalid of ['', '   ', 'null', 'not-a-url', 'javascript:alert(1)', 'file:///app']) {
    assert.throws(() => buildAuthCallbackUrl(invalid))
  }
})

test('sanitizeRedirectPath allows internal app routes and blocks open redirects and auth loops', () => {
  assert.equal(sanitizeRedirectPath('/planner'), '/planner')
  assert.equal(sanitizeRedirectPath('/tasks?filter=urgent'), '/tasks?filter=urgent')
  assert.equal(sanitizeRedirectPath(null), '/')
  assert.equal(sanitizeRedirectPath('https://evil.example.com'), '/')
  assert.equal(sanitizeRedirectPath('//evil.example.com'), '/')
  assert.equal(sanitizeRedirectPath('/login'), '/')
  assert.equal(sanitizeRedirectPath('/signup'), '/')
  assert.equal(sanitizeRedirectPath('/auth/callback'), '/')
})

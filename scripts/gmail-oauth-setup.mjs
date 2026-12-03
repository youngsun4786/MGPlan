#!/usr/bin/env node
/**
 * One-time local helper to obtain a Gmail API OAuth2 Refresh Token for Maison.
 *
 * Usage:
 *   GMAIL_CLIENT_ID="xxx.apps.googleusercontent.com" \
 *   GMAIL_CLIENT_SECRET="GOCSPX-xxx" \
 *   node scripts/gmail-oauth-setup.mjs
 *
 * Optional:
 *   GMAIL_OAUTH_SCOPE="https://www.googleapis.com/auth/gmail.modify" (defaults to gmail.readonly)
 */

import http from 'node:http'
import crypto from 'node:crypto'

const PORT = 42813
const REDIRECT_URI = `http://127.0.0.1:${PORT}/oauth2callback`
const CLIENT_ID = (process.env.GMAIL_CLIENT_ID ?? '').trim()
const CLIENT_SECRET = (process.env.GMAIL_CLIENT_SECRET ?? '').trim()
const SCOPE = (
  process.env.GMAIL_OAUTH_SCOPE ?? 'https://www.googleapis.com/auth/gmail.readonly'
).trim()

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error(
    '\nMissing GMAIL_CLIENT_ID or GMAIL_CLIENT_SECRET.\n' +
      'Run:\n' +
      '  GMAIL_CLIENT_ID="..." GMAIL_CLIENT_SECRET="..." node scripts/gmail-oauth-setup.mjs\n',
  )
  process.exit(1)
}

const state = crypto.randomBytes(16).toString('hex')
const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
authUrl.searchParams.set('client_id', CLIENT_ID)
authUrl.searchParams.set('redirect_uri', REDIRECT_URI)
authUrl.searchParams.set('response_type', 'code')
authUrl.searchParams.set('scope', SCOPE)
authUrl.searchParams.set('access_type', 'offline')
authUrl.searchParams.set('prompt', 'consent')
authUrl.searchParams.set('state', state)

console.log('\n=== Maison Gmail OAuth2 Setup ===')
console.log(`1. Ensure "${REDIRECT_URI}" is added as an Authorized Redirect URI in Google Cloud Console.`)
console.log('2. Open this URL in your browser and sign in with the Maison work Gmail account:\n')
console.log(authUrl.toString())
console.log(`\nWaiting for Google OAuth2 callback on ${REDIRECT_URI}...\n`)

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`)
    if (reqUrl.pathname !== '/oauth2callback') {
      res.writeHead(404)
      res.end('Not found')
      return
    }

    const returnedState = reqUrl.searchParams.get('state')
    const error = reqUrl.searchParams.get('error')
    const code = reqUrl.searchParams.get('code')

    if (error) {
      res.writeHead(400, { 'content-type': 'text/plain' })
      res.end(`OAuth error: ${error}`)
      console.error(`OAuth authorization error: ${error}`)
      server.close()
      process.exit(1)
    }

    if (!code || returnedState !== state) {
      res.writeHead(400, { 'content-type': 'text/plain' })
      res.end('Invalid OAuth callback state or missing code.')
      return
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        redirect_uri: REDIRECT_URI,
        grant_type: 'authorization_code',
      }).toString(),
    })

    const tokenJson = await tokenRes.json()
    if (!tokenRes.ok || !tokenJson.refresh_token) {
      res.writeHead(500, { 'content-type': 'text/plain' })
      res.end('Token exchange failed. Check terminal output.')
      console.error('Token exchange failed:', JSON.stringify(tokenJson, null, 2))
      server.close()
      process.exit(1)
    }

    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(
      '<h2>Maison Gmail connected</h2><p>You can close this tab and copy GMAIL_REFRESH_TOKEN from your terminal.</p>',
    )

    console.log('\nSuccess! Add these server-only environment variables to .env.local and Vercel:\n')
    console.log(`GMAIL_CLIENT_ID=${CLIENT_ID}`)
    console.log(`GMAIL_CLIENT_SECRET=${CLIENT_SECRET}`)
    console.log(`GMAIL_REFRESH_TOKEN=${tokenJson.refresh_token}\n`)
    server.close()
    process.exit(0)
  } catch (err) {
    console.error('Unexpected error:', err)
    res.writeHead(500)
    res.end('Internal error')
    server.close()
    process.exit(1)
  }
})

server.listen(PORT, '127.0.0.1')

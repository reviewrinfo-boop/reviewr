import { NextRequest, NextResponse } from 'next/server'

// Email approval is deferred. GET links must never publish or discard a review:
// mail security scanners and link previews may visit them without user intent.
export async function GET(request: NextRequest) {
  return NextResponse.redirect(new URL('/dashboard', request.url))
}

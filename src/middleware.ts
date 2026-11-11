import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const cookieRole = request.cookies.get('user_role')?.value;
  const { pathname } = request.nextUrl;

  if (pathname === '/login') {
    // If already logged in, push them away from login to their respective view
    if (cookieRole) {
      if (cookieRole === 'viewer') {
        return NextResponse.redirect(new URL('/father-view', request.url));
      }
      else if (cookieRole === 'editor' || cookieRole === 'admin') {
        return NextResponse.redirect(new URL('/dashboard', request.url));
      }
      return NextResponse.redirect(new URL('/', request.url));
    }
    return NextResponse.next();
  }

  if (!cookieRole) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // Restrict Viewers to /father-view only
  if (cookieRole === 'viewer' && (pathname === '/' || pathname.startsWith('/dashboard'))) {
    return NextResponse.redirect(new URL('/father-view', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/father-view','/dashboard'],
};
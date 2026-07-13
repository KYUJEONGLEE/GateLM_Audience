const FAVICON = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="10" fill="#176c69"/>
  <path d="M18 18h28v8H27v12h11v-5h-7v-7h16v20H18z" fill="#fff"/>
</svg>`;

export function GET() {
  return new Response(FAVICON, {
    headers: {
      "Cache-Control": "public, max-age=86400",
      "Content-Type": "image/svg+xml"
    }
  });
}

import {copyFileSync,mkdirSync} from 'node:fs';
// Keep the browser worker exactly aligned with the installed PDF.js client.
mkdirSync('public/workspace-assets',{recursive:true});
copyFileSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs','public/workspace-assets/pdf.worker.min.mjs');
import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingIncludes: { '/api/workspace/examples': ['./private-documents/*.pdf'] },
  async headers() { return [{ source: '/:path*', headers: [
    {key:'X-Content-Type-Options',value:'nosniff'},
    {key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},
    {key:'X-Frame-Options',value:'DENY'},
    {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=()'},
  ] }]; },
};
export default nextConfig;

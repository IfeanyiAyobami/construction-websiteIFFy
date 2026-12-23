# KONSADEM staff workspace • December 2026

## Install

The complete folder is based on the saved leadership-corrected Next.js project. Keep your existing .env.local and Netlify variables. Use Node 22.13+ or 24. No password, production export or environment secrets are included.

- **Complete project**: run `npm ci` in the folder containing package.json.
- **Workspace-only update**: merge the contents into your existing project root. Keep any custom changes in next.config.ts when merging its PDF worker copy step. Run `npm install pdfjs-dist@5.4.624 fflate@0.8.2` to add the two dependencies without losing other site packages. The old src/components/workspace-demo.css is no longer imported. Add public/workspace-assets/pdf.worker.min.mjs to .gitignore. It is generated from your installed dependency on dev/build.
- **Supabase**: with migrations 003–006 already installed, run only supabase/007_workspace_collaboration.sql in the SQL Editor for the intended project. It can be reapplied. It adds per-user stars, team recycling/restore and revision comments with optional sheet pins. It preserves files and past decisions. Recycled files remain in storage and accessible to staff; recycling does not revoke access or free space.
- Run `npm run build`, then `npm start`. Open http://localhost:3000/workspace. Use /workspace/staff for staff access management. Staff creation needs the existing server-only service role configuration. For development use `npm run dev`.
- For Git, commit both package files, the workspace assets, changed source, config, migration and tests. Keep .env.local, .next, node_modules and private-documents out of Git. Deploy to your usual host only after checking the local build.

## First review

1. Sign in locally as an administrator. In Settings, choose Import drawings if the two private PDFs have not already been imported. The complete folder includes them under private-documents; the workspace-only update relies on your existing copies. This step writes real drafts to the configured private Supabase bucket. A Git-only deploy does not include those PDFs. Once imported, staff can use them from Supabase.
2. Open Documents, select a draft, assign a different active reviewer, set an optional deadline and submit. On a second account, use Approvals → Assigned to me. Select a sheet, add a pinned note and request changes or approve. The author cannot self-approve.
3. On a returned document choose Upload revision. Compare the new file with the previous revision, then submit it. Older versions are read-only.
4. Use the sun/moon beside notifications on mobile or desktop. Appearance is device-local. Stars follow the account. Admins and the author of the latest revision can recycle/restore a document outside an active review.

## Limits and checks

The overview covers the latest 1,000 revisions and the activity feed the latest 100 events. The storage capacity is a reporting setting. Upload up to 20 files at a time, 50 MB each. PDF and JPEG/PNG preview in the browser. Office and CAD files download to view. Multi-file ZIP downloads are limited to 150 MB of input. Shared download links expire in 60 seconds. Comments refresh on demand; each revision displays its newest 1,000 comments.

Build and local database tests use no production credentials. Verify private storage transfers and login using your own configured environment before deploying.

# KONSADEM unified application merge

This folder combines the updated public website with the full staff workspace.

## Routes
- `/` is the public KONSADEM homepage.
- Existing public routes (`/about`, `/services`, `/projects`, `/team`, `/insights`, `/contact`, and others) remain in the same Next.js app.
- `/workspace` is the private staff document workspace.
- `/workspace/staff` is staff access management.
- Workspace APIs remain under `/api/workspace`; CMS/admin APIs remain under `/api/admin`.

## Merge decisions
- The updated public website was used as the base, so its homepage and public page structure remain intact.
- Workspace files from the full workspace archive were overlaid where they contained the newer implementation.
- The workspace upgrade adds PDF/image review, revision comparison, reviewer collaboration, comments and drawing pins, starred documents, recycle/restore, and workspace assets.
- Dependencies and Next.js PDF worker setup were carried over from the full workspace archive.
- The old demo workspace stylesheet was removed because the upgraded workspace imports `workspace-ui.css`.
- No `.env.local`, production credentials, `node_modules`, or build output is included.

## Setup
1. Use Node.js 22.13+ or 24.
2. Copy `.env.example` to `.env.local` and enter the existing Supabase project values. Keep the same project and credentials already used by the live website/workspace; do not create a new database for this merge.
3. Run `npm ci`.
4. If database migrations `003` through `006` are already installed, apply `supabase/007_workspace_collaboration.sql` once in the same Supabase project. If they are not installed, follow the existing database setup instructions and apply migrations in order.
5. Run `npm run build`, then `npm start` (or `npm run dev` for development).
6. Test the public homepage and `/workspace` separately, including staff sign-in, uploads, previews, approvals, revisions, and permissions, before deployment.

## Important
The archive merge is source-level; it does not migrate or copy production database records, uploaded private storage objects, environment variables, or hosting settings. Preserve the current Supabase project and hosting environment. Do not deploy until the local build succeeds and the workspace has been tested with the intended credentials.

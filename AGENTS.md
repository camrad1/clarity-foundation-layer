<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Render the public platform presentation at `/`, sign-in at `/auth`, and permanently redirect `/about` home; share entry session/email-link routing so existing authenticated destinations and recovery links remain intact.
- Reuse the data-network graphic and public theme tokens across homepage and sign-in to keep public branding cohesive without changing private dashboards.

- Google OAuth reauthorization keeps status "connected" only when the connection was connected/authorized and already has a property/customer selected; scheduled syncs require status "connected" plus that config. Why: reauth must not silently stop nightly syncs, and disconnected records must never auto-sync.
- Search Console backfill chunks are weekly, not monthly. Why: monthly query_page pulls exceed the server CPU limit.
- Search Console backfill slices process at most 2 chunks per request (20s budget). Why: larger slices hit the server CPU limit and die before marking any chunk complete.

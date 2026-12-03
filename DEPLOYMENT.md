# Deploy PupPlus to Cloudflare Pages

1. Create a D1 database named `pupplus` and set its database ID in `wrangler.toml`.
2. Apply migrations in order:
   - `npx wrangler d1 execute pupplus --remote --file=migrations/0001_initial.sql`
   - `npx wrangler d1 execute pupplus --remote --file=migrations/0002_multisport.sql`
   - `npx wrangler d1 execute pupplus --remote --file=migrations/0003_facilities.sql`
3. Connect this GitHub repository to Cloudflare Pages. Build command: `npm run build`; output directory: `dist`.
4. In Pages → Settings → Functions → D1 database bindings, bind variable `DB` to the `pupplus` database.
5. Add the custom domain `pupplus.xyz` after the first successful deployment.

## Current MVP notes

- The discovery API supports public game listings and activity creation.
- The facility schema supports facilities, spaces, reservations, and events. The public `GET /api/facilities` endpoint lists active facilities.
- Dedicated sport routes are available at `/sports` and `/sports/:sport`.
- The facility workspace is available at `/facilities/dashboard`. Its current setup form is a local preview only; it does not save a facility to D1.
- Facility write operations, staff permissions, player authentication, booking confirmation, and payments must be secured before enabling live facility management. Do not treat demo IDs or local preview state as authentication, and do not accept real payments until a verified payment integration is implemented.

# Deploy PupPlus to Cloudflare Pages

1. In Cloudflare, create a D1 database named `pupplus`.
2. Replace `REPLACE_WITH_YOUR_D1_DATABASE_ID` in `wrangler.toml` with its database ID.
3. Apply the schema: `npx wrangler d1 execute pupplus --remote --file=migrations/0001_initial.sql`.
4. Connect this GitHub repository to Cloudflare Pages. Framework preset: **Vite**; build command: `npm run build`; output directory: `dist`.
5. In Pages → Settings → Functions → D1 database bindings, bind variable `DB` to the `pupplus` database.
6. Add custom domain `pupplus.xyz` after the first successful deployment.

## Current MVP notes
The discovery API and basic spot reservation API are included. Authentication and payment processing are not enabled yet. Do not treat the demo account flow as secure authentication or accept real payments until email verification and Stripe Connect are implemented.
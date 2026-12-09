# Plantavibras privacy policy

Live at **https://mrhumildad.github.io/plantavibras-privacy/**.

This is the public home of the Plantavibras privacy policy, linked from the
Google Play listing. It is standalone so the URL survives the app repository
going private.

The page is `index.html`: one plain HTML file, no scripts, no external fonts,
no login and no downloads. `.nojekyll` stops GitHub Pages from running Jekyll.

## Publishing

- Public repository, `main` branch.
- **Settings → Pages → Build and deployment → Source: Deploy from a branch**,
  branch `main`, folder `/ (root)`.
- **Enforce HTTPS** on (the github.io certificate is provisioned automatically).
- Do not enable private Pages access control: the policy must be readable by
  anyone, without a login.

## Keep it in sync

The policy's source of truth is `public/privacy.html` in the app repository.

- Edit `public/privacy.html`.
- Run `npm run privacy:sync` in the app repository. This rewrites `index.html`.
- Commit both files there. `npm test` (`src/privacyPolicy.test.ts`) fails if
  they differ.
- Copy the new `index.html` here and push.

## Custom domain (optional)

To use `privacy.plantavibras.com`:

- add a `CNAME` file at the root containing `privacy.plantavibras.com`;
- add a CNAME DNS record for `privacy` pointing to `mrhumildad.github.io`;
- enable **Enforce HTTPS** in the Pages settings.

Then update the Play Console URL.

## Keep this repo minimal

Only the policy page, the `.nojekyll` marker and this README. No app code,
keys, analytics or user data.

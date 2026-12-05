# FlatLedger

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.3.0.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

Local development and production use separate Firebase projects:

- `npm start` / `ng serve` uses `flat-ledger-dev`.
- `npm run build` uses production project `flat-ledger-c07ba`.

Angular selects the Firebase configuration through build configurations; do not edit the project
config manually when switching environments. The Firebase CLI aliases in `.firebaserc` are `dev`
and `prod`, with `dev` as the safe default. Build with the matching Angular configuration before
deploying Hosting, and always specify the target project:

```bash
npx ng build --configuration development
firebase deploy --only hosting,firestore:rules --project dev

npm run build
firebase deploy --only hosting,firestore:rules --project prod
```

Set up Google sign-in, Firestore, and the `localhost` authorized domain in the development
project. Add a development treasurer and test flats/billing months there; do not use production
resident data for local tests.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.

## Firebase data and access

The public dashboard reads only documents marked `isPublic: true`. Firestore returns whole
documents, so remove resident names, email addresses, UIDs, UTRs, proof data, and other private
fields before setting this flag on any existing document. Do not mark legacy documents public
until they have been reviewed and cleaned.

Create these documents in Firestore Console:

- `billingMonths/{YYYY-MM}`: `monthKey`, `label`, `defaultAmount`, `status` (`open` or `closed`),
  `createdAt` (timestamp), and `isPublic: true`.
- `flats/{documentId}`: `flatNumber`, `isActive`, and `isPublic: true`.
  Do not include resident identity fields.
- `treasurers/{firebase-auth-uid}`: `isActive: true`. Enable Google sign-in in Firebase
  Authentication first. Only the matching signed-in account can read this document.

Authorized treasurers sign in and record full monthly payments directly from the dashboard using
the **Mark paid** action. New payment documents contain the month, flat, amount, and automatic
creation/update timestamps; they do not store a transaction date or payment mode. Legacy payment
records are not migrated automatically. Clean approved records of old private fields and mark them
`isPublic: true` if they should appear in the ledger. Keep other legacy records private and review
them before creating new payments for those flats.

Treasurers can use **Mark unpaid** on a paid flat to permanently delete that month's payment
record. The dashboard asks for confirmation first; this action does not preserve an audit history.
Authorized treasurers can also export the selected month's complete active-flat ledger as a PDF.

Before deploying, copy [firestore.rules](./firestore.rules) into the Firebase Console's Firestore
Rules editor and publish them. These rules allow public reads only for documents marked
`isPublic: true`, restrict payment writes to active treasurers, and deny client changes to flats,
billing months, and treasurer access. Keep the public documents free of private fields: Firestore
rules do not redact individual fields from a document.

### Importing flats from CSV

The Console does not provide a simple CSV upload for a collection. Use the one-time Admin SDK
importer instead. It uses each `flatNumber` as the Firestore document ID, sets `isPublic: true`,
and never overwrites existing documents. Matching existing flats are skipped, so you can safely
rerun the full CSV to add new flats. Conflicting existing data stops the import without writes.
The example file contains placeholder data; replace it with the apartment's real flat list before
applying it.

1. Copy `scripts/flats.example.csv` to `scripts/flats.csv`, then replace the sample rows with the
   real `flatNumber,isActive,isPublic` values. Set `isPublic` to `true` for each public flat.
2. Authenticate locally with Google Application Default Credentials (for example,
   `gcloud auth application-default login`) or set `GOOGLE_APPLICATION_CREDENTIALS` to a
   service-account JSON file stored outside this repository. The account needs Firestore write
   permission. Never commit or share that credential.
3. First run a dry run:

   ```bash
   npm run import:flats -- --file scripts/flats.csv --project-id YOUR_FIREBASE_PROJECT_ID
   ```

4. After confirming the project and every flat number, run:

   ```bash
   npm run import:flats -- --file scripts/flats.csv --project-id YOUR_FIREBASE_PROJECT_ID --apply --confirm-project YOUR_FIREBASE_PROJECT_ID
   ```

The dry run validates the CSV without connecting to Firestore. On apply, existing matching flats are
left unchanged and only new flats are created in one batch.

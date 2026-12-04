import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const inputPath = path.resolve(options.file);
  const csv = await readFile(inputPath, 'utf8');
  const flats = parseFlatsCsv(csv);

  console.log(`Project: ${options.projectId}`);
  console.log(`CSV: ${inputPath}`);
  console.log(`Flats in CSV: ${flats.length}`);
  for (const flat of flats) {
    console.log(`  ${flat.flatNumber}: active=${flat.isActive}, public=${flat.isPublic}`);
  }

  if (!options.apply) {
    console.log('CSV validation only. Existing Firestore flats are checked when you apply.');
    return;
  }
  if (options.confirmProject !== options.projectId) {
    throw new Error(
      'For safety, --confirm-project must exactly match --project-id when using --apply.',
    );
  }

  initializeApp({
    credential: applicationDefault(),
    projectId: options.projectId,
  });

  const firestore = getFirestore();
  const references = flats.map((flat) => firestore.collection('flats').doc(flat.flatNumber));
  const existingSnapshots = await firestore.getAll(...references);
  const existingFlatNumbers = await findExistingFlatNumbers(
    firestore,
    flats.map((flat) => flat.flatNumber),
  );
  const snapshotsById = new Map(existingSnapshots.map((snapshot) => [snapshot.id, snapshot]));
  const matchesByFlatNumber = new Map();
  for (const match of existingFlatNumbers) {
    const matches = matchesByFlatNumber.get(match.flatNumber) ?? [];
    matches.push(match);
    matchesByFlatNumber.set(match.flatNumber, matches);
  }

  const alreadyPresent = [];
  const toCreate = [];
  const conflicts = [];
  for (const flat of flats) {
    const documentSnapshot = snapshotsById.get(flat.flatNumber);
    const numberMatches = matchesByFlatNumber.get(flat.flatNumber) ?? [];
    if (numberMatches.length > 1) {
      conflicts.push(`flat number "${flat.flatNumber}" exists in multiple documents`);
    } else if (numberMatches.length === 1 && numberMatches[0].documentId !== flat.flatNumber) {
      conflicts.push(
        `flat number "${flat.flatNumber}" already exists in document "${numberMatches[0].documentId}"`,
      );
    } else if (documentSnapshot?.exists) {
      const current = documentSnapshot.data();
      if (
        numberMatches.length !== 1 ||
        current['flatNumber'] !== flat.flatNumber ||
        current['isActive'] !== flat.isActive ||
        current['isPublic'] !== flat.isPublic
      ) {
        conflicts.push(`document "${flat.flatNumber}" exists with different flat data`);
      } else {
        alreadyPresent.push(flat.flatNumber);
      }
    } else if (numberMatches.length > 0) {
      conflicts.push(`flat number "${flat.flatNumber}" already exists in Firestore`);
    } else {
      toCreate.push(flat);
    }
  }

  if (conflicts.length > 0) {
    throw new Error(
      `No documents were written. Resolve these conflicts first: ${conflicts.join('; ')}`,
    );
  }

  console.log(`Already present (left unchanged): ${alreadyPresent.length}`);
  console.log(`New flats to create: ${toCreate.length}`);
  if (toCreate.length === 0) {
    console.log('All CSV flats already exist with matching values; nothing was changed.');
    return;
  }

  const batch = firestore.batch();
  toCreate.forEach((flat) => {
    const { flatNumber, isActive, isPublic } = flat;
    batch.create(firestore.collection('flats').doc(flatNumber), {
      flatNumber,
      isActive,
      isPublic,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  await batch.commit();
  console.log(`Created ${toCreate.length} flat documents; existing flats were not changed.`);
}

async function findExistingFlatNumbers(firestore, flatNumbers) {
  const existing = [];
  const flatsCollection = firestore.collection('flats');

  for (let start = 0; start < flatNumbers.length; start += 30) {
    const chunk = flatNumbers.slice(start, start + 30);
    const snapshot = await flatsCollection
      .where('flatNumber', 'in', chunk)
      .select('flatNumber')
      .get();
    existing.push(
      ...snapshot.docs.map((document) => ({
        flatNumber: document.get('flatNumber'),
        documentId: document.id,
      })),
    );
  }

  return existing;
}

function parseArguments(args) {
  const options = { apply: false, file: '', projectId: '', confirmProject: '' };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === '--apply') {
      options.apply = true;
      continue;
    }

    const [name, inlineValue] = argument.split('=', 2);
    if (name !== '--file' && name !== '--project-id' && name !== '--confirm-project') {
      throw new Error(`Unknown option: ${argument}`);
    }

    const value = inlineValue ?? args[++index];
    if (!value || value.startsWith('--')) {
      throw new Error(`Missing value for ${name}.`);
    }
    if (name === '--file') {
      options.file = value;
    } else if (name === '--project-id') {
      options.projectId = value;
    } else {
      options.confirmProject = value;
    }
  }

  if (!options.file) {
    throw new Error('Provide a CSV file with --file.');
  }
  if (!options.projectId) {
    throw new Error('Provide the Firebase project ID with --project-id.');
  }

  return options;
}

function parseFlatsCsv(csv) {
  const lines = csv
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim());
  if (lines.length < 2) {
    throw new Error('The CSV must contain a header and at least one flat.');
  }

  const headers = parseCsvRow(lines[0]).map((header) => header.trim());
  const allowedHeaders = new Set(['flatNumber', 'isActive', 'isPublic']);
  if (
    headers.length === 0 ||
    headers.some((header) => !allowedHeaders.has(header)) ||
    !headers.includes('flatNumber') ||
    !headers.includes('isActive') ||
    !headers.includes('isPublic') ||
    new Set(headers).size !== headers.length
  ) {
    throw new Error('CSV headers must include flatNumber, isActive, and isPublic.');
  }

  const column = Object.fromEntries(headers.map((header, index) => [header, index]));
  const seenFlatNumbers = new Set();
  return lines.slice(1).map((line, rowIndex) => {
    const values = parseCsvRow(line);
    if (values.length !== headers.length) {
      throw new Error(
        `CSV row ${rowIndex + 2} has ${values.length} values; expected ${headers.length}.`,
      );
    }

    const flatNumber = values[column['flatNumber']].trim();
    validateFlatNumber(flatNumber, rowIndex + 2);
    if (seenFlatNumbers.has(flatNumber)) {
      throw new Error(`CSV row ${rowIndex + 2} repeats flat number "${flatNumber}".`);
    }
    seenFlatNumbers.add(flatNumber);

    const activeValue = values[column['isActive']].trim().toLowerCase();
    if (activeValue !== 'true' && activeValue !== 'false') {
      throw new Error(`CSV row ${rowIndex + 2} must set isActive to true or false.`);
    }

    const publicValue = values[column['isPublic']].trim().toLowerCase();
    if (publicValue !== 'true') {
      throw new Error(
        `CSV row ${rowIndex + 2} must set isPublic to true for dashboard visibility.`,
      );
    }

    return { flatNumber, isActive: activeValue === 'true', isPublic: true };
  });
}

function parseCsvRow(line) {
  const values = [];
  let value = '';
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === ',' && !quoted) {
      values.push(value);
      value = '';
    } else {
      value += character;
    }
  }

  if (quoted) {
    throw new Error('The CSV contains an unclosed quoted value.');
  }
  values.push(value);
  return values;
}

function validateFlatNumber(flatNumber, rowNumber) {
  if (
    !flatNumber ||
    flatNumber.includes('/') ||
    flatNumber === '.' ||
    flatNumber === '..' ||
    /^__.*__$/.test(flatNumber) ||
    Buffer.byteLength(flatNumber, 'utf8') > 1500
  ) {
    throw new Error(`CSV row ${rowNumber} has an invalid flatNumber/document ID.`);
  }
}

main().catch((error) => {
  console.error(`Flat import failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});

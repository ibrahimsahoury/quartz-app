// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/stored-files.js — the closed stores of Supabase, for connection.js: the photos of the papers, and the files of the program.
//  Every failure is an ActionError whose message can be shown to the employee as it is (errors.js).
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. PHOTOS
//    2. ALL THE PHOTOS, FOR A COPY
//    3. FILES OF THE PROGRAM
// ══════════════════════════════════════════════════════════════════════
import { ActionError, isObject, noAnswer, photoError, readableError } from './errors.js';
import { hashOfBytes } from './hash.js';
import { patientFetch } from './patient-fetch.js';

// ──────────────────────────────────────────────────────────────────────
//  1. PHOTOS
// ──────────────────────────────────────────────────────────────────────
const PHOTO_ENDINGS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// What the library made of Storage's answer. ! When an answer breaks off in the middle, goes silent (patient-fetch.js) or is none of Storage's
// (null, a number), it throws the browser's own error instead of handing it on. Such an error has no status.
const fromStorage = (asked) => asked.catch((error) => ({ data: null, error }));

// Sends a photo to its path. ! Nothing is ever replaced there: one that lies there already is the same photo.
export async function putPhoto(supabase, path, blob) {
  const { data, error } = await fromStorage(supabase.storage.from('photos').upload(path, blob, { contentType: blob.type }));
  const isAlreadyThere = error !== null && String(error.statusCode) === '409';
  if (isAlreadyThere) {
    return;
  }
  if (error) {
    throw photoError(error);
  }
  if (typeof data.fullPath !== 'string') {   // Storage says where it lies; another word under a yes is not its own
    throw noAnswer(data);
  }
}

// Saves a photo under a name made from its content, so sending the same one again changes nothing.
// → its path, e.g. 'returns/3f2a….jpg'
export async function uploadPhoto(supabase, folder, blob) {
  const ending = PHOTO_ENDINGS[blob.type];
  if (ending === undefined) {
    throw new ActionError('نوع الصورة غير مدعوم.', false, '', true);   // as final as a refusal: the next time it is the same photo
  }
  const path = `${folder}/${await hashOfBytes(await blob.arrayBuffer())}.${ending}`;
  await putPhoto(supabase, path, blob);
  return path;
}

const PHOTO_ADDRESS_SECONDS = 60 * 60;

// The photos are private: each gets an address that works for an hour. → Map of path → address
export async function photoAddresses(supabase, paths) {
  if (paths.length === 0) {
    return new Map();
  }
  const { data, error } = await fromStorage(supabase.storage.from('photos').createSignedUrls(paths, PHOTO_ADDRESS_SECONDS));
  if (error) {
    throw readableError(error, error.status ?? 0);
  }
  if (!data.every(({ path }) => typeof path === 'string')) {
    throw noAnswer(data);
  }
  return new Map(data.filter((photo) => photo.signedUrl).map((photo) => [photo.path, photo.signedUrl]));
}

// ──────────────────────────────────────────────────────────────────────
//  2. ALL THE PHOTOS, FOR A COPY
// ──────────────────────────────────────────────────────────────────────
const LISTED_AT_ONCE = 1000;

// What lies in one folder of the store. ! It is asked until an answer is empty: a server may give fewer at once than it was asked for.
// → [{ path, size in bytes }]
export async function listPhotos(supabase, folder) {
  const photos = [];
  while (true) {
    const { data, error } = await fromStorage(supabase.storage.from('photos').list(folder,
      { limit: LISTED_AT_ONCE, offset: photos.length, sortBy: { column: 'name', order: 'asc' } }));
    if (error) {
      throw readableError(error, error.status ?? 0);
    }
    if (!Array.isArray(data)) {
      throw noAnswer(data);
    }
    if (data.length === 0) {
      return photos;
    }
    photos.push(...data.map(({ name, metadata }) => ({ path: `${folder}/${name}`, size: metadata?.size ?? 0 })));
  }
}

const NOT_THERE = '404';

// Does Storage itself say that it has no such file? It answers 400 then, and its reason is the number in the body (as in errors.js). ! Nothing else
// says so: a request that took too long, an address that is too old and a page of the network are no answer about the photo.
async function isNotThere(answer) {
  const told = await answer.json().catch(() => null);
  return isObject(told) && String(told.statusCode) === NOT_THERE;
}

// The bytes of one photo. address: of photoAddresses(), so the browser needs one request for it and not two. Not kept by the browser: a
// thousand of them would push everything else out of its place. → a Uint8Array, or null: the store has no such photo
export async function readPhoto(address) {
  const answer = await patientFetch(address, { cache: 'no-store' }).catch((error) => { throw readableError(error, 0); });
  if (answer.ok) {
    const bytes = await answer.arrayBuffer().catch((error) => { throw readableError(error, 0); });   // it was cut on its way
    return new Uint8Array(bytes);
  }
  if (await isNotThere(answer)) {
    return null;
  }
  throw noAnswer(answer.status);
}

// ──────────────────────────────────────────────────────────────────────
//  3. FILES OF THE PROGRAM
// ──────────────────────────────────────────────────────────────────────
// Only a signed-in employee gets it. Asked for anew each time: the browser must not answer with an old one.
export async function readProgramFile(supabase, path) {
  const { data, error } = await fromStorage(supabase.storage.from('program').download(path, {}, { cache: 'no-store' }));
  if (error) {
    throw readableError(error, error.status ?? 0);   // without a status nothing whole arrived: it was cut on its way
  }
  return data;
}

// ════════════════════════════ END OF FILE ════════════════════════════

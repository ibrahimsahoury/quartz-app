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

// The store of the photos, for one sending. signal: cuts it. ! The library takes none for a photo that is sent, so its request itself is given it
function photoStore(supabase, signal) {
  const store = supabase.storage.from('photos');   // made anew each time: no other sending is cut with this one
  if (signal !== undefined) {
    const { fetch: ask } = store;
    store.fetch = (address, options) => ask(address, { ...options, signal });
  }
  return store;
}

const BAD_REQUEST = 400;

// What Storage may say of a photo. number: its reason, in the body of its answer · words: the sentences that go with it, and the codes of a newer Storage
const ALREADY_THERE = { number: 409, words: ['The resource already exists', 'ResourceAlreadyExists', 'KeyAlreadyExists'] };
const NOT_THERE     = { number: 404, words: ['Object not found', 'The specified key does not exist.', 'NoSuchKey'] };

// Is this what Storage itself says of the photo? It answers 400, and its reason is the number in the body. When the answer's own status is that number,
// only the words prove that Storage wrote it: a 409 or a 404 may be of something on the way, e.g. of Cloudflare when it can't find the server, and the
// library puts the status in the place of a number that the body does not have. ! Under any other status it is no word about the photo, whatever stands
// in the body: a server in trouble (503) says nothing about one.
const isItsWord = ({ status, statusCode, code, message }, { number, words }) =>
  (status === BAD_REQUEST && String(statusCode) === String(number))
  || ([BAD_REQUEST, number].includes(status) && [message, code].some((word) => words.includes(word)));

// Sends a photo to its path. ! Nothing is ever replaced there: one that lies there already is the same photo.
// signal: cuts it on its way, when nobody waits for it any more. Then nobody knows whether it came.
export async function putPhoto(supabase, path, blob, signal) {
  const { data, error } = await fromStorage(photoStore(supabase, signal).upload(path, blob, { contentType: blob.type }));
  const isAlreadyThere = error !== null && isItsWord(error, ALREADY_THERE);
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

// The hash in the name of a photo, or null: the program names none otherwise, but the data may. name: its path, or an address of it
export const hashIn = (name) => /\/([0-9a-f]{64})\.\w+(?:\?|$)/.exec(name)?.[1] ?? null;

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
// → [{ path, size in bytes, or null when the store does not tell it }]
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
    photos.push(...data.map(({ name, metadata }) => ({ path: `${folder}/${name}`, size: metadata?.size ?? null })));
  }
}

let askedAlone = 0;   // how many questions there were about one photo alone

// The address of one photo, asked about it alone: an answer for many may lack one that is there, and here the store itself says whether it has it.
// ! Each time another address, also than that of photoAddresses(). The store signs one with the second of the question and the second of its end alone:
// the same question in the same second gets the same address, and there again whatever something on the way keeps under it. So each question asks for a
// second more than the one before it. → its address, or null: the store itself says that it has no such photo
export async function addressOfPhoto(supabase, path) {
  askedAlone += 1;
  const { data, error } = await fromStorage(supabase.storage.from('photos').createSignedUrl(path, PHOTO_ADDRESS_SECONDS + askedAlone));
  if (error && isItsWord(error, NOT_THERE)) {
    return null;
  }
  if (error) {
    throw readableError(error, error.status ?? 0);
  }
  return data.signedUrl;
}

const WHOLE_FILE = 200;

// Does this answer bring a file as the store has it? ! The other yeses bring a part of it (206), nothing (204), or what something on the way made of it
// (203), and a browser opens a part of a photo as if it were all of it.
export const bringsWholeFile = (answer) => answer.status === WHOLE_FILE;

// Is this the photo of this address, all of it? ! Something on the way may call a part of it the whole. Without a hash in its name nobody can tell.
export async function isPhotoOf(address, photo) {
  const hash = hashIn(address);
  return hash === null || await hashOfBytes(await photo.arrayBuffer()) === hash;
}

// The bytes of one photo. address: of photoAddresses(), so the browser needs one request for it and not two. Not kept by the browser: a
// thousand of them would push everything else out of its place. signal: cuts it on its way. → a Uint8Array, or null: the store has no such photo.
// ! They may still be a page of the network: whoever asks for a photo knows it by its hash and its size (backup/photos.js)
export async function readPhoto(address, signal) {
  const answer = await patientFetch(address, { cache: 'no-store', signal }).catch((error) => { throw readableError(error, 0); });
  if (bringsWholeFile(answer)) {
    const bytes = await answer.arrayBuffer().catch((error) => { throw readableError(error, 0); });   // it was cut on its way
    return new Uint8Array(bytes);
  }
  const told = await answer.json().catch(() => null);
  if (isObject(told) && isItsWord({ ...told, status: answer.status }, NOT_THERE)) {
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

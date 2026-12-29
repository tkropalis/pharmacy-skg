/**
 * Poster links (decision D34): gives each printed poster an id and keeps where it hangs.
 *
 *   pnpm --filter @pharmacy-skg/web poster add "Είσοδος, Τσιμισκή 43" 40.6326,22.9409
 *   pnpm --filter @pharmacy-skg/web poster list
 *
 * `add` picks a free id, writes its QR code as an SVG and prints the link and the new value of
 * POSTERS, the Vercel environment variable that api/poster.ts reads. The list of places is kept
 * in ~/.pharmacy-skg, outside the repository, which is public: a poster can hang at someone's
 * home. A poster that moves keeps its id: change its position in posters.json and run `list`.
 */
import { randomInt } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { cityAt } from '@pharmacy-skg/core';
import encodeQR from 'qr';

interface Poster {
  place: string;
  lat: number;
  lon: number;
  added: string;
}

const DIR = join(homedir(), '.pharmacy-skg');
const FILE = join(DIR, 'posters.json');
/** No 0, O, 1 or I, which people mix up when they type the address. */
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
/** Four decimals: about 10 m. */
const DECIMALS = 4;

async function load(): Promise<Record<string, Poster>> {
  try {
    return JSON.parse(await readFile(FILE, 'utf8')) as Record<string, Poster>;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
}

/** Three random characters with at least one digit, so an id never spells a word. */
function newId(taken: Readonly<Record<string, Poster>>): string {
  for (;;) {
    const id = Array.from({ length: 3 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    if (/\d/.test(id) && !(id in taken)) return id;
  }
}

/** In capitals the address fits the smallest QR code there is (21 by 21 squares). */
const link = (id: string) => `HTTPS://FRMK.APP/${id}`;

function printValue(posters: Readonly<Record<string, Poster>>): void {
  const places = Object.entries(posters).map(([id, p]) => [id, [p.lat, p.lon]]);
  console.log(
    `\nPOSTERS in Vercel (Production), then redeploy:\n${JSON.stringify(Object.fromEntries(places))}`,
  );
}

async function add(place: string, position: string): Promise<void> {
  const [lat = NaN, lon = NaN] = position
    .split(',')
    .map((part) => Number(Number.parseFloat(part).toFixed(DECIMALS)));
  const city = cityAt({ lat, lon });
  if (city === undefined) throw new Error(`${position} is not in an area the app covers.`);

  const posters = await load();
  const id = newId(posters);
  posters[id] = { place, lat, lon, added: new Date().toISOString().slice(0, 10) };
  await mkdir(DIR, { recursive: true });
  await writeFile(FILE, `${JSON.stringify(posters, null, 2)}\n`);
  const qr = join(DIR, `${id}.svg`);
  await writeFile(qr, encodeQR(link(id), 'svg', { ecc: 'medium', border: 4 }));

  console.log(`${id}  ${place} (${city.name.el})\n${link(id)}\n${qr}`);
  printValue(posters);
}

async function list(): Promise<void> {
  const posters = await load();
  for (const [id, p] of Object.entries(posters)) {
    console.log(`${id}  ${p.added}  ${p.lat},${p.lon}  ${p.place}`);
  }
  printValue(posters);
}

const [command, place, position] = process.argv.slice(2);
if (command === 'add' && place && position) await add(place, position);
else if (command === 'list') await list();
else {
  console.error('Usage: poster add "<place>" <lat>,<lon>\n       poster list');
  process.exitCode = 1;
}

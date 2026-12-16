import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SAMPLE_URL =
  'https://media.githubusercontent.com/media/buildingsmart-community/Community-Sample-Test-Files/31eb1dd0a0406fb9ebf0ebd823b48e1ec95afc08/IFC%202.3.0.1%20(IFC%202x3)/Duplex%20Apartment/Duplex_A_20110907.ifc';
const SAMPLE_SHA256 = 'b347a2c8aa8fff6db896a4417a9c50c22ac0ccd7c5cfc22b99b8d29336c606ed';
const DESTINATION = fileURLToPath(new URL('../ifc/public/samples/duplex.ifc', import.meta.url));

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

const present = await readFile(DESTINATION).catch((error) => {
  if (error.code === 'ENOENT') return null;
  throw error;
});
if (present === null || sha256(present) !== SAMPLE_SHA256) {
  const response = await fetch(SAMPLE_URL);
  if (!response.ok) throw new Error(`${SAMPLE_URL} answered HTTP ${response.status}`);
  const sample = Buffer.from(await response.arrayBuffer());
  const checksum = sha256(sample);
  if (checksum !== SAMPLE_SHA256) throw new Error(`${SAMPLE_URL} has sha256 ${checksum}, expected ${SAMPLE_SHA256}`);
  await mkdir(dirname(DESTINATION), { recursive: true });
  await writeFile(DESTINATION, sample);
}

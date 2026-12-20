// Writes sample-cv.pdf: a synthetic CV (fictional person) used by tests and manual checks.
// Plain PDF 1.4 with the built-in Helvetica font, no dependencies:  node make-sample-cv.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LINES = [
  ['F2', 16, 'Andrei Ionescu'],
  ['F1', 11, 'Junior Full-Stack Developer | Cluj-Napoca | andrei.ionescu@example.com'],
  ['F1', 11, ''],
  ['F2', 12, 'Summary'],
  [
    'F1',
    10,
    'Computer science student looking for a junior or internship role in web development and AI.',
  ],
  ['F1', 11, ''],
  ['F2', 12, 'Skills'],
  ['F1', 10, 'Languages: TypeScript, JavaScript, Python, C#, SQL'],
  ['F1', 10, 'Frameworks: React, Node.js, NestJS, Express, ASP.NET Core, FastAPI'],
  ['F1', 10, 'Data: MongoDB, PostgreSQL, Redis'],
  ['F1', 10, 'Tools: Docker, Git, GitHub Actions, Linux, Jest'],
  ['F1', 11, ''],
  ['F2', 12, 'Experience'],
  ['F1', 10, 'Software Engineering Intern - Nordlight Systems SRL (06/2025 - 09/2025)'],
  ['F1', 10, '- Built REST API endpoints in NestJS with MongoDB for an internal ticketing tool.'],
  ['F1', 10, '- Wrote unit tests with Jest and containerized the service with Docker.'],
  ['F1', 10, 'IT Support Volunteer - Student Association (2023 - 2024)'],
  ['F1', 10, '- Maintained Linux machines and wrote small Python scripts for inventory.'],
  ['F1', 11, ''],
  ['F2', 12, 'Projects'],
  [
    'F1',
    10,
    'PlantWatch - React dashboard for greenhouse sensors (React, TypeScript, PostgreSQL).',
  ],
  [
    'F1',
    10,
    'DocSearch - semantic search over PDFs with FastAPI, embeddings and a vector database.',
  ],
  ['F1', 11, ''],
  ['F2', 12, 'Education'],
  ['F1', 10, 'Technical University of Cluj-Napoca - BSc Computer Science (2022 - 2026)'],
  ['F1', 11, ''],
  ['F2', 12, 'Languages'],
  ['F1', 10, 'Romanian (native), English (C1), German (A2)'],
];

const esc = (s) => s.replace(/[\\()]/g, (c) => '\\' + c);
let y = 800;
const ops = ['BT'];
for (const [font, size, text] of LINES) {
  y -= size + 6;
  if (text) ops.push(`/${font} ${size} Tf 1 0 0 1 50 ${y} Tm (${esc(text)}) Tj`);
}
ops.push('ET');
const stream = ops.join('\n');

const objects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
  `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
];
let pdf = '%PDF-1.4\n';
const offsets = [];
objects.forEach((body, i) => {
  offsets.push(Buffer.byteLength(pdf, 'latin1'));
  pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
});
const xref = Buffer.byteLength(pdf, 'latin1');
pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
pdf += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

writeFileSync(fileURLToPath(new URL('./sample-cv.pdf', import.meta.url)), pdf, 'latin1');
console.log('sample-cv.pdf written');

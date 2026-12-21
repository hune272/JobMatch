import { SKILL_TAXONOMY } from './skills/taxonomy';
import { extractSkillsFromText } from './skills/extract';

/**
 * A stand-in for the local LLM and embedding model (AI_PROVIDER=mock): deterministic, instant,
 * no Ollama. Used by the end-to-end tests and for a quick demo; never the default.
 */

const DIMS = 1024;

function hash(word: string): number {
  let h = 2166136261;
  for (let i = 0; i < word.length; i++) {
    h ^= word.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Bag-of-words vector: texts sharing words get a higher cosine, like a (very) small model. */
export function hashEmbedding(text: string, dims = DIMS): number[] {
  const v = new Array<number>(dims).fill(0);
  const words = text.toLowerCase().match(/[\p{L}\p{N}#+.]+/gu) ?? [];
  for (const w of words) {
    const h = hash(w);
    v[h % dims] += h & 1 ? 1 : -1;
  }
  const norm = Math.hypot(...v) || 1;
  return v.map((x) => x / norm);
}

const category = new Map(SKILL_TAXONOMY.map((s) => [s.canonical, s.category]));

function userText(messages: Array<{ role: string; content: string }>): string {
  return messages.filter((m) => m.role === 'user').map((m) => m.content)[0] ?? '';
}

function facts(text: string): Record<string, unknown> {
  try {
    return JSON.parse(text.slice(text.indexOf('{')));
  } catch {
    return {};
  }
}

/** The JSON answer for one structured-output request, chosen by the fields of its schema. */
export function mockJsonAnswer(
  schema: object,
  messages: Array<{ role: string; content: string }>,
): string {
  const props = Object.keys((schema as { properties?: object }).properties ?? {});
  const text = userText(messages);
  const skills = extractSkillsFromText(text);
  if (props.includes('experience')) {
    return JSON.stringify({
      skills: skills.map((name) => ({
        name,
        category: category.get(name) ?? 'other',
        evidence: name,
      })),
      experience: [],
      projects: [],
      education: [],
      languages: /englez|english/i.test(text) ? [{ name: 'Engleză', level: 'B2' }] : [],
      targetRoles: ['Junior Developer'],
    });
  }
  if (props.includes('must')) {
    const base = { must: skills.slice(0, 5), nice: skills.slice(5, 10), languages: [] };
    if (!props.includes('title')) return JSON.stringify(base);
    // Pasted postings: first line = title; "Company:" and "Location:" lines if present.
    const body = text.replace(/^Text:\s*"*\s*/, '');
    const title = body.split('\n')[0].trim().slice(0, 120) || 'Job';
    const field = (name: string) => body.match(new RegExp(`^${name}:\\s*(.+)$`, 'mi'))?.[1].trim();
    const workMode = /\bremote\b/i.test(body)
      ? 'remote'
      : /\bhybrid\b/i.test(body)
        ? 'hybrid'
        : 'unknown';
    const level = body.match(/\b(internship|junior|mid|senior|lead)\b/i)?.[1].toLowerCase();
    return JSON.stringify({
      ...base,
      title,
      company: field('Company') ?? 'Import',
      location: field('Location') ?? '',
      workMode,
      ...(level ? { seniority: level } : {}),
    });
  }
  if (props.includes('explanation')) {
    return JSON.stringify({
      explanation:
        'Explicație generată în modul de test, fără model local: scorul vine din cerințele pe care le ai și din cele care îți lipsesc. Citește descrierea și decide dacă merită să aplici.',
    });
  }
  if (props.includes('steps')) {
    const skill = String(facts(text).tehnologie_de_invatat ?? 'tehnologia nouă');
    return JSON.stringify({
      steps: [
        'Citește ghidul de început din documentația oficială.',
        'Refă exemplele într-un repo nou, cu commituri mici.',
        'Folosește ce ai învățat într-un proiect pe care îl ai deja.',
      ],
      project: {
        title: `Proiect demonstrativ cu ${skill}`,
        description: `O aplicație mică publicată pe GitHub care folosește ${skill}, cu teste și un README scurt.`,
      },
    });
  }
  if (props.includes('tips')) {
    return JSON.stringify({
      tips: [
        'Pune primele skillurile cerute de job pe care le ai deja.',
        'Mută mai sus experiența care se potrivește cel mai bine cu jobul.',
      ],
    });
  }
  return '{}';
}

import { extractSkillsFromText } from '@jobmatch/shared';

/** Checks shared by every LLM text shown to you (explanations, learning plans, CV advice). */

export const NEGATION =
  /(?<!\p{L})(lipses|lipsă|nu ai|n-ai|nu cuno|fără|nu stăpân|nu are|îți lipse|iti lipse|nu trece|nu pretinde|nu scrie|nu adăuga|înveți|învăța|în curs de)/iu;
export const FOREIGN_SCRIPT = /[Ѐ-ӿ֐-ۿ฀-๿぀-ヿ㐀-鿿가-힯]/;
const CLAIMS = /(?<!\p{L})(ai|cunoști|stăpânești|știi)(?!\p{L})/iu;
const URL = /https?:\/\/|www\./i;

export const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).filter(Boolean);
const lower = (list: Iterable<string>) => new Set([...list].map((s) => s.toLowerCase()));

export interface GroundingFacts {
  /** Skills you have. */
  have: Iterable<string>;
  /** Skills you don't have (the text must not say you have them). */
  lacks: Iterable<string>;
  /** Every skill the text may name. */
  allowed: Iterable<string>;
}

/** Why a text does not fit the facts, or undefined if it does. */
export function checkGrounded(text: string, facts: GroundingFacts): string | undefined {
  if (FOREIGN_SCRIPT.test(text)) return 'nu e scrisă numai în română';
  if (URL.test(text)) return 'conține linkuri (nu sunt permise)';
  const allowed = lower(facts.allowed);
  const invented = extractSkillsFromText(text).filter((s) => !allowed.has(s.toLowerCase()));
  if (invented.length) return `numește tehnologii care nu sunt în date: ${invented.join(', ')}`;
  const have = lower(facts.have);
  const lacks = lower(facts.lacks);
  for (const sentence of sentences(text)) {
    const skills = extractSkillsFromText(sentence).map((s) => s.toLowerCase());
    const negative = NEGATION.test(sentence);
    const wrongNo = negative ? skills.filter((s) => have.has(s) && !lacks.has(s)) : [];
    const wrongYes = negative ? [] : skills.filter((s) => lacks.has(s) && !have.has(s));
    // A sentence can say both ("ai X, dar îți lipsește Y"): only flag it when it names nothing
    // from the other list.
    if (wrongNo.length && !skills.some((s) => lacks.has(s))) {
      return `spune că îi lipsește ce are: ${wrongNo.join(', ')}`;
    }
    if (wrongYes.length && CLAIMS.test(sentence)) {
      return `spune că are ce îi lipsește: ${wrongYes.join(', ')}`;
    }
  }
  return undefined;
}

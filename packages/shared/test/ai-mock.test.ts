import { describe, expect, it } from 'vitest';
import { cosineSimilarity, hashEmbedding, mockJsonAnswer } from '../src';

describe('mock AI (AI_PROVIDER=mock)', () => {
  it('embeddings are normalized, deterministic and closer for texts sharing words', () => {
    const a = hashEmbedding('junior backend developer node.js mongodb');
    expect(a).toHaveLength(1024);
    expect(Math.hypot(...a)).toBeCloseTo(1);
    expect(hashEmbedding('junior backend developer node.js mongodb')).toEqual(a);
    const near = cosineSimilarity(a, hashEmbedding('backend developer node.js'));
    const far = cosineSimilarity(a, hashEmbedding('chef de cuisine paris'));
    expect(near).toBeGreaterThan(far);
  });

  it('answers each structured request by the fields of its schema', () => {
    const cv = [{ role: 'user', content: 'CV: TypeScript, Node.js și Docker. Engleză B2.' }];
    const resume = JSON.parse(mockJsonAnswer({ properties: { skills: {}, experience: {} } }, cv));
    expect(resume.skills.map((s: { name: string }) => s.name)).toEqual(
      expect.arrayContaining(['TypeScript', 'Node.js', 'Docker']),
    );
    const req = JSON.parse(mockJsonAnswer({ properties: { must: {}, nice: {} } }, cv));
    expect(req.must.length).toBeGreaterThan(0);
    const plan = JSON.parse(
      mockJsonAnswer({ properties: { steps: {}, project: {} } }, [
        { role: 'user', content: 'Date:\n{"tehnologie_de_invatat":"Kubernetes"}' },
      ]),
    );
    expect(plan.project.description).toContain('Kubernetes');
    expect(JSON.parse(mockJsonAnswer({ properties: { tips: {} } }, cv)).tips).toHaveLength(2);
  });
});

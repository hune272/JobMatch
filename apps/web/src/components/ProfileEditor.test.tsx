import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ParsedResumeSchema, type ParsedResume } from '@jobmatch/shared';
import { ProfileEditor } from './ProfileEditor';

const parsed: ParsedResume = ParsedResumeSchema.parse({
  skills: [
    {
      name: 'React.js',
      canonical: 'React',
      category: 'framework',
      evidence: 'React.js, Node',
      known: true,
    },
    {
      name: 'Docker',
      canonical: 'Docker',
      category: 'devops',
      evidence: 'Docker Compose',
      known: true,
    },
  ],
  experience: [{ title: 'Intern', company: 'Acme', bullets: ['API REST'] }],
  languages: [{ name: 'engleză', level: 'B2' }],
});

function setup(confirmed = false) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const onConfirm = vi.fn().mockResolvedValue(undefined);
  render(
    <ProfileEditor value={parsed} confirmed={confirmed} onSave={onSave} onConfirm={onConfirm} />,
  );
  return { onSave, onConfirm };
}

it('groups skills by category and shows the evidence as a tooltip', () => {
  setup();
  expect(screen.getByRole('heading', { name: 'Framework-uri' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'DevOps' })).toBeInTheDocument();
  expect(screen.getAllByText('dovadă')[0]).toHaveAttribute('title', 'Din CV: „React.js, Node”');
});

it('removes, adds (normalized), renames and sets a level, then saves', async () => {
  const { onSave } = setup();
  const save = screen.getByRole('button', { name: 'Salvează modificările' });
  expect(save).toBeDisabled();

  fireEvent.click(screen.getByRole('button', { name: 'Șterge Docker' }));
  fireEvent.change(screen.getByLabelText('Skill nou'), { target: { value: 'nestjs' } });
  fireEvent.click(screen.getByRole('button', { name: 'Adaugă skill' }));
  fireEvent.change(screen.getByLabelText('Nume skill React'), { target: { value: 'ReactJS' } });
  fireEvent.change(screen.getByLabelText('Nivel React'), { target: { value: 'intermediate' } });

  fireEvent.click(save);
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  const sent: ParsedResume = onSave.mock.calls[0][0];
  expect(sent.skills.map((s) => [s.name, s.canonical, s.category, s.level])).toEqual([
    ['ReactJS', 'React', 'framework', 'intermediate'],
    ['nestjs', 'NestJS', 'framework', undefined],
  ]);
  expect(sent.experience).toEqual(parsed.experience);
});

it('edits experience bullets and languages, and confirms with the edits', async () => {
  const { onConfirm } = setup();
  fireEvent.change(screen.getByLabelText('Realizări (una pe rând)'), {
    target: { value: 'API REST\nTeste Jest\n' },
  });
  const langRow = screen.getByLabelText('Nivel limbă');
  fireEvent.change(langRow, { target: { value: 'C1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmă profilul' }));
  await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
  const sent: ParsedResume = onConfirm.mock.calls[0][0];
  expect(sent.experience[0].bullets).toEqual(['API REST', 'Teste Jest']);
  expect(sent.languages).toEqual([{ name: 'engleză', level: 'C1' }]);
});

it('shows "Profil confirmat" when nothing changed since confirming', () => {
  setup(true);
  const bar = screen.getByRole('button', { name: 'Profil confirmat' });
  expect(bar).toBeDisabled();
  expect(within(document.body).queryByText('Ai modificări nesalvate.')).not.toBeInTheDocument();
});

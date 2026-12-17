/** The 8 screens of phase 1, in the order you first use them (see docs/spec.md). */
export interface Screen {
  path: string;
  /** Where the sidebar link points (for routes with params). */
  href: string;
  label: string;
  description: string;
}

export const SCREENS: Screen[] = [
  {
    path: 'onboarding',
    href: '/onboarding',
    label: 'Onboarding',
    description:
      'Încarci CV-ul, urmărești parsarea, apoi setezi preferințele (orașe, remote, nivel, salariu).',
  },
  {
    path: 'profil',
    href: '/profil',
    label: 'Profil',
    description:
      'Skillurile extrase, grupate pe categorii, cu dovada din CV; editezi și vezi istoricul versiunilor.',
  },
  {
    path: 'joburi',
    href: '/joburi',
    label: 'Joburi',
    description:
      'Lista de joburi cu filtre, scor de potrivire, skilluri potrivite și lipsă; căutare text și semantică.',
  },
  {
    path: 'joburi/:id',
    href: '/joburi/exemplu',
    label: 'Detaliu job',
    description:
      'Descrierea, cerințele extrase, defalcarea scorului, explicația și sugestii de adaptare a CV-ului.',
  },
  {
    path: 'recomandari',
    href: '/recomandari',
    label: 'Recomandări',
    description: '„Aplică acum”, „Aproape” (lipsesc 1–2 skilluri) și companii de urmărit.',
  },
  {
    path: 'skill-gap',
    href: '/skill-gap',
    label: 'Skill gap',
    description:
      'Skillurile lipsă care deblochează cele mai multe joburi, cu resurse și o idee de proiect.',
  },
  {
    path: 'tracker',
    href: '/tracker',
    label: 'Tracker',
    description: 'Kanban pe stări: salvat, aplicat, interviu, ofertă, respins, cu note și date.',
  },
  {
    path: 'setari',
    href: '/setari',
    label: 'Setări',
    description:
      'Surse active, companii urmărite, frecvența alertelor, export date, ștergere cont.',
  },
];

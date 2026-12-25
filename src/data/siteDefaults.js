/** Starting values for the menu, site details, notice, forms and pages (Admin → Website). */

export const DEFAULT_NAVIGATION = {
  /** dropdown: '' none | 'wings' | 'divisions' (filled by themselves) | 'links' (own list) */
  menu: [
    { id: 'home', label: 'Home', to: '/' },
    { id: 'about', label: 'About Us', to: '/about' },
    { id: 'membership', label: 'Membership', to: '/membership' },
    { id: 'projects', label: 'Projects', to: '/projects', dropdown: 'wings', allLabel: 'All Project Wings →' },
    { id: 'events', label: 'Events', to: '/events', dropdown: 'divisions', allLabel: 'All Event Divisions →' },
    { id: 'fest', label: 'Fest Registrations', to: '/fest-registrations' },
    {
      id: 'vault',
      label: 'IETE Vault',
      to: '/vault',
      dropdown: 'links',
      links: [
        { label: 'Merch', to: '/vault' },
        { label: 'IDs', to: '/vault/ids' },
      ],
    },
    { id: 'gallery', label: 'Gallery', to: '/gallery' },
  ],
  top: [
    { id: 'cbit', label: 'CBIT', to: 'https://www.cbit.ac.in/' },
    { id: 'iete', label: 'IETE India', to: 'https://www.iete.org/' },
  ],
  footer: [
    {
      id: 'pages',
      title: 'Navigation',
      dropdown: 'links',
      links: [
        { label: 'About Us', to: '/about' },
        { label: 'Membership', to: '/membership' },
        { label: 'Project Wings', to: '/projects' },
        { label: 'Events & Divisions', to: '/events' },
        { label: 'Fest Registrations', to: '/fest-registrations' },
        { label: 'IETE Vault', to: '/vault' },
        { label: 'Photo Gallery', to: '/gallery' },
      ],
    },
    { id: 'wings', title: 'Project Wings', dropdown: 'wings', links: [] },
    {
      id: 'connect',
      title: 'Connect & Bodies',
      dropdown: 'links',
      links: [
        { label: 'Chat with a Student / Alumni →', to: '/chat-with-a-student' },
        { label: 'CBIT Official Website', to: 'https://www.cbit.ac.in/' },
        { label: 'IETE India Headquarters', to: 'https://www.iete.org/' },
      ],
    },
  ],
};

export const DEFAULT_SITE_DETAILS = {
  logo: '/IETE_Logo.png',
  brandName: 'CBIT IETE',
  brandLine: 'CBIT · Student Forum',
  browserTitle: 'IETE Student Forum (ISF) | CBIT Hyderabad',
  browserText:
    'Official portal of the IETE Student Forum (ISF) at Chaitanya Bharathi Institute of Technology (CBIT), Hyderabad.',
  shareImage: '',
  mainColor: '#0304d2',
  darkColor: '#05053a',
  desk: 'ECE Block',
  siteUrl: '',
  phone: '',
  instagram: '',
  linkedin: '',
  youtube: '',
  whatsapp: '',
  facebook: '',
  x: '',
};

/** Chat with a Student. Numbers are kept as typed in the form, so they may be texts. */
export const DEFAULT_CHAT_SETTINGS = {
  on: true,
  newPerDay: '3',
  newPerStudent: '5',
  inARow: '5',
  reportsToPause: '2',
  blockedWords: [],
  who: ['School student', 'Parent', 'CBIT student', 'Student from another college', 'Alumni', 'Someone else'],
  replies: [
    'Hi! Happy to help.',
    'I am a little busy now. I will reply by tonight.',
    'Could you tell me a bit more?',
    'Someone else on this page knows this better than I do.',
  ],
  reasons: ['Rude or unkind', 'Spam or selling something', 'Asks for personal details', 'Something else'],
};

export const DEFAULT_SITE_NOTICE = {
  on: false,
  id: '',
  title: '',
  text: '',
  image: '',
  button: '',
  link: '',
  from: '',
  until: '',
  where: 'home',
};

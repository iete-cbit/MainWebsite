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
  phone: '',
  instagram: '',
  linkedin: '',
  youtube: '',
  whatsapp: '',
  facebook: '',
  x: '',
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

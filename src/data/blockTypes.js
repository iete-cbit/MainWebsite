/**
 * Sections an admin can add to any page (Admin → Pages → Add section).
 * The admin form for each one is built from `fields`; src/components/blocks/Block.jsx draws it.
 */

const f = (key, label, type = 'text', more = {}) => ({ key, label, type, ...more });

const HEAD = [f('eyebrow', 'Small heading (optional)'), f('title', 'Heading (optional)')];
const BACKGROUND = f('background', 'Background', 'select', {
  options: [['white', 'White'], ['tint', 'Light blue'], ['navy', 'Dark blue']],
  value: 'white',
});
const RICH = { rows: 7, note: 'Empty line = new paragraph. Start lines with "- " for a list. **Two stars** make bold. [words](/membership) makes a link.' };

export const BLOCK_TYPES = {
  text: {
    label: 'Text',
    icon: 'text',
    hint: 'A heading and paragraphs',
    fields: [
      ...HEAD,
      f('text', 'Text', 'textarea', { ...RICH, required: true }),
      f('align', 'Position', 'select', { options: [['left', 'Left'], ['center', 'Centre']], value: 'left' }),
      BACKGROUND,
    ],
  },
  photoText: {
    label: 'Photo and text',
    icon: 'image',
    hint: 'A photo next to some text',
    fields: [
      f('image', 'Photo', 'image', { wide: true, required: true }),
      ...HEAD,
      f('text', 'Text', 'textarea', RICH),
      f('button', 'Button text (optional)'),
      f('link', 'Button opens', 'link'),
      f('side', 'Photo is on the', 'select', { options: [['left', 'Left'], ['right', 'Right']], value: 'left' }),
      BACKGROUND,
    ],
  },
  gallery: {
    label: 'Photo gallery',
    icon: 'images',
    hint: 'Many photos that open full size',
    fields: [
      ...HEAD,
      f('photos', 'Photos', 'photos', { captions: true, wide: true }),
      f('style', 'Style', 'select', { options: [['grid', 'Grid'], ['slide', 'Sideways scrolling']], value: 'grid' }),
      BACKGROUND,
    ],
  },
  cards: {
    label: 'Cards',
    icon: 'grid',
    hint: 'Boxes with a photo or icon, heading and text',
    fields: [
      ...HEAD,
      f('list', 'Cards', 'items', {
        one: 'card',
        fields: [
          f('title', 'Heading', 'text', { required: true, wide: true }),
          f('text', 'Text', 'textarea'),
          f('image', 'Photo (optional)', 'image', { wide: true }),
          f('icon', 'Icon, if there is no photo', 'icon'),
          f('button', 'Link text (optional)'),
          f('link', 'Link opens', 'link', { wide: true }),
        ],
      }),
      BACKGROUND,
    ],
  },
  people: {
    label: 'People',
    icon: 'users',
    hint: 'Team, faculty, speakers or guests with photos',
    fields: [
      ...HEAD,
      f('list', 'People', 'items', {
        one: 'person',
        fields: [
          f('title', 'Name', 'text', { required: true }),
          f('text', 'Role'),
          f('image', 'Photo', 'image', { wide: true }),
          f('link', 'Profile link (optional)', 'link', { wide: true }),
        ],
      }),
      BACKGROUND,
    ],
  },
  numbers: {
    label: 'Numbers',
    icon: 'hash',
    hint: 'Big numbers with labels',
    fields: [
      ...HEAD,
      f('list', 'Numbers', 'items', {
        one: 'number',
        fields: [f('value', 'Number', 'text', { required: true }), f('title', 'Label', 'text', { required: true })],
      }),
      BACKGROUND,
    ],
  },
  schedule: {
    label: 'Schedule',
    icon: 'calendar',
    hint: 'A timeline of dates, times or steps',
    fields: [
      ...HEAD,
      f('list', 'Lines', 'items', {
        one: 'line',
        fields: [
          f('value', 'Date or time', 'text', { placeholder: 'e.g. 10:00 AM' }),
          f('title', 'Heading', 'text', { required: true }),
          f('text', 'Text', 'textarea'),
        ],
      }),
      BACKGROUND,
    ],
  },
  faq: {
    label: 'Questions and answers',
    icon: 'help',
    hint: 'Questions that open when clicked',
    fields: [
      ...HEAD,
      f('list', 'Questions', 'items', {
        one: 'question',
        fields: [
          f('title', 'Question', 'text', { required: true, wide: true }),
          f('text', 'Answer', 'textarea', { required: true, rows: 4 }),
        ],
      }),
      BACKGROUND,
    ],
  },
  video: {
    label: 'Video',
    icon: 'video',
    hint: 'YouTube, Google Drive, Instagram or an uploaded video',
    fields: [
      ...HEAD,
      f('video', 'Video', 'video', { wide: true, required: true }),
      f('text', 'Text under the video (optional)', 'textarea'),
      BACKGROUND,
    ],
  },
  buttons: {
    label: 'Message with buttons',
    icon: 'pointer',
    hint: 'A short message and up to three buttons',
    fields: [
      ...HEAD,
      f('text', 'Text', 'textarea'),
      f('list', 'Buttons', 'items', {
        one: 'button',
        max: 3,
        fields: [f('title', 'Button text', 'text', { required: true }), f('link', 'Opens', 'link', { required: true })],
      }),
      { ...BACKGROUND, value: 'tint' },
    ],
  },
  logos: {
    label: 'Sponsors and partners',
    icon: 'heart',
    hint: 'A row of logos',
    fields: [
      ...HEAD,
      f('list', 'Logos', 'items', {
        one: 'logo',
        fields: [
          f('title', 'Name', 'text', { required: true }),
          f('link', 'Website (optional)', 'link'),
          f('image', 'Logo', 'image', { wide: true, required: true }),
        ],
      }),
      BACKGROUND,
    ],
  },
  embed: {
    label: 'Google Form or map',
    icon: 'map',
    hint: 'Show a form, map, sheet, slides or calendar on the page',
    fields: [
      ...HEAD,
      f('url', 'Link, embed code or place name', 'text', {
        wide: true,
        required: true,
        note: 'Google Forms, Sheets, Slides, Calendar, Drive files and Canva links work. For a map, type the address of the place.',
      }),
      f('height', 'Height', 'select', { options: [['380', 'Short'], ['600', 'Medium'], ['900', 'Tall'], ['1400', 'Very tall']], value: '600' }),
      BACKGROUND,
    ],
  },
  upcoming: {
    label: 'Upcoming events',
    icon: 'ticket',
    hint: 'The next events from the calendar, updated by itself',
    fields: [
      ...HEAD,
      f('count', 'How many events', 'select', { options: ['3', '6', '9'], value: '3' }),
      BACKGROUND,
    ],
  },
  albums: {
    label: 'Latest photo albums',
    icon: 'album',
    hint: 'The newest albums, updated by itself',
    fields: [
      ...HEAD,
      f('count', 'How many albums', 'select', { options: ['3', '6', '9'], value: '3' }),
      BACKGROUND,
    ],
  },
};

/** What a new section starts with. */
export function newBlock(type) {
  const block = { type };
  for (const x of BLOCK_TYPES[type].fields) {
    block[x.key] = x.value ?? (x.type === 'items' || x.type === 'photos' ? [] : '');
  }
  return block;
}

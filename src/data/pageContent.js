/**
 * Everything on the website's pages that can be changed from Admin → Pages.
 *
 * Each page lists its sections in their normal order, and each section lists its fields with the
 * starting text. Only changed values are stored (content.siteText), under "page.section.field".
 * A field with `at` is stored somewhere else in the content instead, e.g. at: 'aboutConfig.email'.
 *
 * {desk} in any text becomes the desk location from Admin → Site details, {fest} the fest name and
 * {motto} the motto from the Home page.
 *
 * A section with `sameAs` shows what is typed in another section, so its Edit button opens that one.
 *
 * Used by the website, the admin panel and the API, so keep this file free of React.
 */

import { COUNTED } from '../utils/counts.js';

const text = (key, label, value = '', more = {}) => ({ key, label, type: 'text', value, ...more });
const long = (key, label, value = '', more = {}) => ({ key, label, type: 'textarea', value, ...more });
const items = (key, label, one, fields, value, more = {}) => ({ key, label, type: 'items', one, fields, value, ...more });
const field = (key, label, type = 'text', more = {}) => ({ key, label, type, ...more });

const eyebrow = (value) => text('eyebrow', 'Small heading', value);
const title = (value) => text('title', 'Heading', value);

const PARAGRAPHS = 'Leave an empty line between paragraphs.';

export const PAGES = [
  {
    id: 'home',
    label: 'Home',
    path: '/',
    sections: [
      {
        id: 'welcome',
        label: 'Welcome banner',
        hint: 'First screen: tagline, welcome text and background video',
        pinned: true,
        fields: [
          text('tagline', 'Tagline (also on the opening screen and About)', 'INNOVATE.CONNECT.ENGINEER.', { wide: true, maxLength: 160 }),
          text('heading', 'Welcome heading (also on About)', '', { at: 'aboutConfig.chapterTitle', wide: true }),
          long('intro', 'Welcome text (also on About)', '', { at: 'aboutConfig.chapterSubtitle' }),
          field('video', 'Background video', 'video', { at: 'aboutConfig.heroVideoUrl', wide: true }),
          field('overlay', 'How dark the video looks behind the text', 'range', {
            at: 'aboutConfig.heroVideoOverlay', min: 0.25, max: 0.88, step: 0.03, value: 0.58, wide: true,
          }),
          field('poster', 'Photo shown while the video loads', 'image', { at: 'aboutConfig.heroVideoPoster', wide: true }),
        ],
      },
      {
        id: 'opening',
        label: 'Opening logo screen',
        hint: 'White screen with the logo and the tagline of the welcome banner, shown when the website opens',
        fixed: true,
        canHide: true,
        sameAs: { page: 'home', section: 'welcome' },
        fields: [],
      },
      {
        id: 'carousel',
        label: 'Photo slides',
        hint: 'Large rotating photos with a heading and buttons',
        fields: [
          text('title', 'Heading above the slides', 'Highlights at CBIT IETE', { wide: true }),
          items('slides', 'Slides', 'slide', [
            field('image', 'Photo', 'image', { wide: true }),
            field('title', 'Heading', 'text', { wide: true, required: true }),
            field('subtitle', 'Text', 'textarea'),
            field('caption', 'Photo caption', 'text', { wide: true }),
            field('primaryCta.label', 'Main button'),
            field('primaryCta.to', 'Main button opens', 'link'),
            field('secondaryCta.label', 'Second button'),
            field('secondaryCta.to', 'Second button opens', 'link'),
          ], [], { at: 'heroSlides', min: 1 }),
        ],
      },
      {
        id: 'numbers',
        label: 'Numbers',
        hint: 'Members, wings, workshops and so on',
        fields: [
          items('numbers', 'Numbers', 'number', [
            field('label', 'Label', 'text', { required: true, placeholder: 'Active Student Members' }),
            field('count', 'Where the number comes from', 'select', {
              value: '', options: [['', 'I type it'], ...Object.entries(COUNTED).map(([id, [name]]) => [id, `Counted: ${name}`])],
            }),
            field('value', 'Number', 'text', { required: true, placeholder: '500+', showIf: (v) => !COUNTED[v.count] }),
          ], [], { at: 'impactStats' }),
        ],
      },
      {
        id: 'about',
        label: 'About the chapter',
        hint: 'Short introduction with the logo and motto',
        fields: [
          eyebrow('About the Chapter'),
          title('Advancing Core Electronics & Communication Engineering at CBIT'),
          long('text', 'Text', 'Based at Chaitanya Bharathi Institute of Technology, the IETE Student Forum connects undergraduates from all engineering disciplines with specialized project wings, hands-on workshops, fest arenas, and senior alumni mentorship.'),
          text('button', 'Link text', 'About CBIT IETE'),
          text('mottoLabel', 'Heading above the motto', 'Official IETE Motto'),
          text('motto', 'Motto (Sanskrit)', '', { at: 'aboutConfig.mottoSanskrit' }),
          text('mottoMeaning', 'Motto meaning', '', { at: 'aboutConfig.mottoEnglish' }),
        ],
      },
      {
        id: 'membership',
        label: 'Membership',
        hint: 'Why students should join, with a link to the Membership page',
        fields: [
          eyebrow('IETE Membership'),
          title('Grow Beyond the Classroom'),
          long('text', 'Text', 'IETE membership provides students with an opportunity to become part of a professional community dedicated to Electronics, Telecommunications and emerging technologies. It offers a platform to enhance technical knowledge, explore innovative ideas, participate in workshops and technical events, connect with industry professionals, and develop valuable skills beyond academics. Through IETE, students can expand their technical exposure, collaborate with like-minded individuals and take meaningful steps towards their professional growth.', { rows: 6 }),
          text('button', 'Link text', 'Explore Membership'),
        ],
      },
      {
        id: 'wings',
        label: 'Project wings',
        hint: 'Cards for every project wing',
        manage: ['wings', 'Edit project wings'],
        fields: [
          eyebrow('Projects & Labs'),
          title('Technical Wings'),
          text('button', 'Link text', 'View All Wings'),
          text('cardLink', 'Link on each card', 'Explore Wing →'),
        ],
      },
      {
        id: 'events',
        label: 'Events',
        hint: 'Cards for every event division',
        manage: ['events', 'Edit events'],
        fields: [
          eyebrow('Events'),
          title('Hackathons, Workshops & Conferences'),
          text('cardLink', 'First link on each card', 'View Division →'),
          text('cardCalendar', 'Second link on each card', 'View Calendar →'),
          text('button', 'Link under the cards', 'View Calendar'),
        ],
      },
      {
        id: 'fest',
        label: 'Fest showcase',
        hint: 'Large fest title followed by every fest event',
        manage: ['dhyuthi', 'Edit fest events'],
        fields: [
          text('title', 'Fest name (used everywhere on the website)', 'DHYUTHI', { wide: true }),
          text('gallery', 'Photo button', 'View Gallery'),
        ],
      },
      {
        id: 'gallery',
        label: 'Life at CBIT photos',
        hint: 'Sideways-scrolling photo gallery',
        fields: [
          eyebrow('Life at CBIT IETE'),
          title('Campus Labs & Event Moments'),
          field('photos', 'Photos', 'photos', { at: 'campusGallery', captions: true, wide: true }),
        ],
      },
      {
        id: 'vault',
        label: 'IETE Vault',
        hint: 'First items from the Vault, under the heading of the Vault page',
        manage: ['merch', 'Edit Vault merch'],
        fields: [
          eyebrow('Executive Board Store'),
          text('button', 'Link text', 'Open the Vault'),
          field('count', 'How many items to show', 'select', { options: ['3', '6', '9'], value: '3' }),
        ],
      },
      {
        id: 'people',
        label: 'People',
        hint: 'First people from the student directory',
        manage: ['directory', 'Edit people'],
        fields: [
          eyebrow('Core & Alumni Network'),
          title('Chat with a CBIT Student or Alumni'),
          long('text', 'Text', 'Connect directly via LinkedIn or Instagram for career advice, core placements, and wing guidance.'),
          text('button', 'Button', 'Open Full Directory'),
          field('count', 'How many people to show', 'select', { options: ['3', '6', '9', '12'], value: '3' }),
        ],
      },
    ],
  },
  {
    id: 'about',
    label: 'About us',
    path: '/about',
    sections: [
      {
        id: 'welcome',
        label: 'Welcome banner',
        hint: 'The tagline, heading and text of the welcome banner on the Home page',
        pinned: true,
        sameAs: { page: 'home', section: 'welcome' },
        fields: [],
      },
      {
        id: 'overview',
        label: 'Overview',
        hint: 'Who we are, with the logo and motto card',
        fields: [
          eyebrow('01 · Overview'),
          title('IETE-ISF CBIT'),
          long('text', 'Text', [
            'The Institution of Electronics and Telecommunication Engineers (IETE) Student Forum at Chaitanya Bharathi Institute of Technology (CBIT), Hyderabad, is an interdisciplinary technical community open to students across all engineering branches.',
            'IETE–ISF CBIT is a student-driven technical forum dedicated to fostering innovation, technical excellence and collaborative learning. It provides a platform for students to explore emerging technologies, develop practical skills and transform their ideas into meaningful projects.',
            'The forum welcomes students from all engineering disciplines, including ECE, Electronics and VLSI Design (EVL), Computer Science and Engineering (CSE), Electrical and Electronics Engineering (EEE), Information Technology (IT) and other allied branches.',
            'By bringing together students with diverse technical interests and perspectives, IETE–ISF CBIT encourages interdisciplinary collaboration and creates an environment where knowledge, creativity and innovation come together.',
          ].join('\n\n'), { rows: 12, note: PARAGRAPHS }),
          text('mottoLabel', 'Heading above the motto', 'Official Motto', { wide: true }),
          items('facts', 'Facts in the card', 'fact', [
            field('name', 'Name', 'text', { required: true }),
            field('value', 'Value', 'text', { required: true }),
          ], [
            { name: 'Institution', value: 'CBIT, Gandipet' },
            { name: 'Community', value: 'All Engineering Branches' },
            { name: 'Centre', value: 'IETE Hyderabad' },
          ]),
          text('button1', 'First button', 'Take Membership'),
          text('button2', 'Second button', 'Meet Core & Alumni'),
        ],
      },
      {
        id: 'purpose',
        label: 'Purpose',
        hint: 'What the forum offers, with a list of opportunities',
        fields: [
          eyebrow('02 · Purpose'),
          title('Bridging Academics & Real Hardware Engineering'),
          long('text', 'Text', [
            "The Institution of Electronics and Telecommunication Engineers (IETE) is one of India's leading professional societies dedicated to the advancement of Electronics, Telecommunications and Information Technology. It promotes technical education, professional development, research and innovation through various academic and industry-oriented initiatives.",
            'At Chaitanya Bharathi Institute of Technology (CBIT), Hyderabad, the IETE Student Forum (ISF) carries forward this vision by creating opportunities for undergraduate students from all disciplines to connect theoretical knowledge with practical engineering applications, encouraging interdisciplinary learning and collaboration.',
          ].join('\n\n'), { rows: 8, note: PARAGRAPHS }),
          text('listIntro', 'Line above the list', 'Through its initiatives, IETE–ISF CBIT provides students with opportunities to:', { wide: true }),
          items('list', 'List', 'point', [
            field('label', 'Heading', 'text', { wide: true, required: true }),
            field('text', 'Text', 'textarea'),
          ], [
            { label: 'Hands-on Technical Workshops', text: 'Participate in practical workshops, including PCB design and other hardware-oriented activities, along with collaborative initiatives such as OUCE interactions.' },
            { label: 'Industry Expert Sessions', text: 'Interact with professionals and experts from the telecommunications, VLSI and semiconductor industries.' },
            { label: 'Technical Events & Competitions', text: "Explore hardware and software prototyping through events such as Aavishkar, IETE Students' Day celebrations and other technical activities." },
            { label: 'Career Guidance & Mentorship', text: 'Gain insights into core placements, GATE preparation, higher education and MS opportunities through expert sessions and alumni interactions.' },
          ]),
          long('closing', 'Closing text', 'Through these initiatives, the forum strives to transform classroom learning into practical experience and prepare students to meet the challenges of an evolving technological landscape.'),
        ],
      },
      {
        id: 'vision',
        label: 'Vision',
        fields: [
          eyebrow('03 · Vision'),
          title('Our Vision'),
          long('text', 'Text', [
            'To establish IETE–ISF CBIT as a vibrant, inclusive and innovation-driven technical community that inspires students to explore emerging technologies, think creatively and develop solutions to real-world engineering challenges.',
            'We envision creating an environment where students from diverse engineering disciplines come together to exchange knowledge, collaborate on innovative ideas and transform their technical interests into practical achievements. Through continuous learning, industry exposure and interdisciplinary engagement, we aspire to nurture future-ready engineers equipped with the technical competence, creativity and confidence to contribute meaningfully to technological advancement and society.',
          ].join('\n\n'), { rows: 9, note: PARAGRAPHS }),
        ],
      },
      {
        id: 'mission',
        label: 'Mission',
        fields: [
          eyebrow('04 · Mission'),
          title('Our Mission'),
          long('text', 'Line under the heading', 'Our mission is to bridge the gap between academic learning and practical engineering by providing students with opportunities to:'),
          items('list', 'Mission points', 'point', [field('text', 'Text', 'textarea', { required: true })], [
            'Encourage hands-on learning through technical projects and practical applications.',
            'Promote interdisciplinary collaboration among students from different engineering branches.',
            'Organize workshops, technical sessions, hackathons and knowledge-sharing activities.',
            'Connect students with industry professionals, experts and alumni.',
            'Develop leadership, teamwork, communication and problem-solving skills.',
            'Create opportunities to explore emerging technologies and innovative ideas.',
          ].map((t) => ({ text: t }))),
        ],
      },
      {
        id: 'activities',
        label: 'Activities',
        hint: 'What IETE does, as cards with icons',
        fields: [
          eyebrow('05 · Activities'),
          title('What IETE does'),
          items('list', 'Activities', 'activity', [
            field('title', 'Heading', 'text', { required: true }),
            field('icon', 'Icon', 'icon'),
            field('text', 'Text', 'textarea'),
          ], [
            { icon: 'wrench', title: 'Workshops & Technical Sessions', text: 'Hands-on workshops, expert talks, seminars and technical sessions help students gain practical exposure, understand industry trends and learn about emerging technologies.' },
            { icon: 'zap', title: 'Hackathons & Technical Events', text: 'Technical competitions, ideathons, hackathons and interactive challenges encourage creativity, innovation, critical thinking and problem-solving.' },
            { icon: 'cpu', title: 'Technical Project Wings', text: 'Specialized project wings provide students with opportunities to explore domains such as Embedded Systems and IoT, Communication Systems and VLSI through practical projects, experimentation and collaborative development.' },
            { icon: 'building', title: 'Industrial Exposure', text: 'Industrial visits and interactions with professionals provide insights into real-world engineering practices, technologies and workplace environments.' },
            { icon: 'users', title: 'Alumni & Industry Connect', text: 'Interactions with alumni, industry experts and experienced professionals help students gain guidance, mentorship and valuable career insights.' },
            { icon: 'sparkles', title: 'Fest Arenas & Student Activities', text: 'Technical fest events, project exhibitions, interactive games and creative challenges provide students with opportunities to showcase their talents and participate beyond academics.' },
          ]),
        ],
      },
      {
        id: 'community',
        label: 'Community',
        hint: 'Branches that take part',
        fields: [
          eyebrow('06 · Community'),
          title('A Multidisciplinary Community'),
          long('text', 'Text', [
            'IETE–ISF CBIT is built by and for students across engineering disciplines. We believe that innovation becomes more meaningful when students from diverse technical backgrounds come together to learn, design, and build.',
            'Students from various branches bring their own perspectives, technical knowledge and problem-solving approaches, contributing to a collaborative learning environment.',
          ].join('\n\n'), { rows: 6, note: PARAGRAPHS }),
          items('list', 'Branches', 'branch', [
            field('code', 'Short name', 'text', { required: true }),
            field('title', 'Full name', 'text', { required: true }),
            field('text', 'Text', 'textarea'),
          ], [
            { code: 'ECE', title: 'Electronics & Communication Engineering (ECE)', text: 'Contributing to communication systems, signal processing, embedded technologies and electronic design.' },
            { code: 'EVL', title: 'Electronics & VLSI Design (EVL)', text: 'Exploring semiconductor devices, digital design, chip design and integrated circuits.' },
            { code: 'CSE', title: 'Computer Science & Engineering (CSE)', text: 'Contributing through programming, software development, AI/ML and computational solutions.' },
            { code: 'EEE', title: 'Electrical & Electronics Engineering (EEE)', text: 'Bringing expertise in electrical systems, power electronics, control systems and automation.' },
            { code: 'IT', title: 'Information Technology (IT)', text: 'Supporting software technologies, data-driven applications, networking and digital solutions.' },
            { code: 'Allied', title: 'Other Allied Branches', text: 'Adding diverse technical perspectives, interdisciplinary ideas and innovative approaches to collaborative projects.' },
          ]),
        ],
      },
      {
        id: 'beyond',
        label: 'Beyond technical learning',
        fields: [
          eyebrow('07 · Beyond'),
          title('Beyond Technical Learning'),
          long('text', 'Text', [
            'At IETE–ISF CBIT, we believe that engineering education extends beyond technical knowledge and classroom learning. We encourage students to take initiative, embrace responsibilities and actively participate in activities that contribute to their overall development.',
            'Through organizing events, collaborating with teams, interacting with professionals and taking part in various initiatives, students get opportunities to develop essential skills such as leadership, communication, teamwork, time management and problem-solving.',
            'We strive to create an environment where students not only grow technically but also build the confidence, creativity and professional skills needed to navigate their future careers.',
          ].join('\n\n'), { rows: 9, note: PARAGRAPHS }),
        ],
      },
      {
        id: 'motto',
        label: 'Large motto',
        hint: 'Four big animated words at the end of the page',
        fields: [
          text('word1', 'First word', 'LEARN.', { maxLength: 16 }),
          text('word2', 'Second word', 'COLLABORATE.', { maxLength: 16 }),
          text('word3', 'Third word', 'INNOVATE.', { maxLength: 16 }),
          text('word4', 'Fourth word (in blue)', 'GROW', { maxLength: 16 }),
        ],
      },
    ],
  },
  {
    id: 'membership',
    label: 'Membership',
    path: '/membership',
    sections: [
      {
        id: 'top',
        label: 'Page heading',
        pinned: true,
        fields: [
          eyebrow('CBIT · IETE Student Forum'),
          title('IETE Membership'),
          long('text', 'Introduction', 'The Institution of Electronics and Telecommunication Engineers (IETE) is a professional organization that promotes the advancement of Electronics, Telecommunications, Information Technology and other emerging technological fields.', { rows: 4 }),
          long('text2', 'Second paragraph', 'IETE membership provides students with an opportunity to become part of a wider professional network and engage with a community of engineers, researchers, academicians and technology enthusiasts.', { rows: 4 }),
        ],
      },
      {
        id: 'benefits',
        label: 'Benefits',
        hint: 'Numbered cards',
        fields: [
          eyebrow('What You Gain'),
          title('Benefits of IETE Membership'),
          items('list', 'Benefits', 'benefit', [
            field('title', 'Heading', 'text', { required: true }),
            field('icon', 'Icon', 'icon'),
            field('points', 'Points', 'lines', { note: 'One point per line.' }),
          ], [
            { icon: 'book', title: 'Technical Knowledge and Learning', points: ['Access to technical resources, publications and learning opportunities.', 'Exposure to emerging technologies and advancements in engineering.', 'Opportunities to enhance subject knowledge beyond classroom learning.'] },
            { icon: 'calendar', title: 'Workshops and Technical Events', points: ['Participation in technical workshops, seminars, webinars and conferences.', 'Exposure to practical applications of engineering concepts.', 'Opportunities to participate in technical competitions and hackathons.'] },
            { icon: 'cpu', title: 'Projects and Innovation', points: ['Opportunities to explore and work on projects in areas such as Embedded Systems, IoT, Communication and VLSI.', 'Encouragement to develop innovative ideas and practical solutions.', 'Collaboration with students sharing similar technical interests.'] },
            { icon: 'globe', title: 'Networking and Industry Exposure', points: ['Interaction with industry professionals, experts and academicians.', 'Opportunities to attend guest lectures and technical discussions.', 'Exposure to industrial visits and professional environments.'] },
            { icon: 'award', title: 'Professional and Personal Development', points: ['Development of teamwork, leadership and communication skills.', 'Opportunities to participate in student chapter activities and take up responsibilities.', 'Building connections with fellow students and professionals.'] },
          ]),
        ],
      },
      {
        id: 'apply',
        label: 'Plans and application form',
        hint: 'Needed for students to apply, so it cannot be hidden',
        required: true,
        manage: ['membership', 'Edit plans and form choices'],
        fields: [
          eyebrow('Enrollment'),
          text('title', 'Heading before signing in', 'Membership Plans'),
          text('signInTitle', 'Sign-in box heading', 'Sign in to Apply'),
          long('signInText', 'Sign-in box text', 'Sign in to see the plan for your year of study and complete your application.'),
          long('closed', 'Message while applications are closed', 'Membership applications are currently closed. Please check back later or visit the IETE desk at the {desk}.'),
          text('otherTitle', 'Heading for students of other colleges', 'CBIT Students Only'),
          long('otherText', 'Text for students of other colleges', 'Membership enrollment on this portal is exclusively for CBIT students.'),
        ],
      },
      {
        id: 'why',
        label: 'Closing message',
        fields: [
          title('Why Become an IETE Member?'),
          long('text', 'Text', 'Being an IETE member is an opportunity to go beyond academic learning, explore your technical interests, gain practical exposure and connect with a professional engineering community. It encourages students to learn, collaborate, innovate and prepare themselves for future career opportunities.', { rows: 4 }),
          text('button', 'Button', 'Join IETE Today'),
        ],
      },
    ],
  },
  {
    id: 'projects',
    label: 'Projects',
    path: '/projects',
    sections: [
      {
        id: 'top',
        label: 'Page heading',
        pinned: true,
        fields: [
          eyebrow('Projects · Technical Wings'),
          title('Explore Our Project Wings'),
          long('text', 'Text', 'Select a wing below to open its dedicated page, lab infrastructure, and student hardware portfolio.'),
          text('button', 'Button', 'Pitch a Project'),
        ],
      },
      {
        id: 'list',
        label: 'Wings',
        hint: 'Cards for every project wing',
        manage: ['wings', 'Edit project wings'],
        fields: [text('count', 'Words after the number of projects', 'Active Projects', { wide: true })],
      },
      {
        id: 'wing',
        label: 'Headings on each wing page',
        fixed: true,
        manage: ['wings', 'Edit project wings'],
        fields: [
          text('overview', 'Overview heading', 'Wing Overview'),
          text('projects', 'Projects heading', 'Wing Projects'),
          text('equipment', 'Equipment heading', 'Lab Equipment'),
          text('button', 'Button', 'Join or Pitch a Project'),
          text('emptyTitle', 'Heading when a wing has no projects', 'No Projects Listed Yet', { wide: true }),
          long('emptyText', 'Text when a wing has no projects', "New projects for the {wing} are coming soon. Have an idea you'd like to build with our team?", { note: '{wing} becomes the name of the wing.' }),
        ],
      },
      {
        id: 'pitch',
        label: 'Join and pitch form',
        fixed: true,
        fields: [
          text('pitchTitle', 'Pitch heading', 'Pitch a Project'),
          text('joinTitle', 'Join heading', 'Join a Technical Wing'),
          long('pitchText', 'Pitch text', 'Share your idea, links, and supporting documents.'),
          long('joinText', 'Join text', 'Send your interest, links, and resume to join the wing.'),
          items('steps', 'What happens next', 'step', [field('text', 'Text', 'textarea', { required: true })], [
            { text: 'Wing leads review your proposal and attached files.' },
            { text: "We'll reach out to {email} with next steps." },
            { text: 'Shortlisted ideas get lab access and mentorship.' },
          ], { note: "{email} becomes the student's email address." }),
        ],
      },
    ],
  },
  {
    id: 'events',
    label: 'Events',
    path: '/events',
    sections: [
      {
        id: 'top',
        label: 'Page heading',
        pinned: true,
        fields: [
          eyebrow('Events & Divisions'),
          title('Hackathons, Workshops & Conferences'),
          long('text', 'Text', 'Browse our technical event divisions or jump straight into upcoming campus sessions.'),
        ],
      },
      {
        id: 'divisions',
        label: 'Event divisions',
        hint: 'Cards for every event division',
        manage: ['events', 'Edit events'],
        fields: [text('cardLink', 'Link on each card', 'Open Division →', { wide: true })],
      },
      {
        id: 'calendar',
        label: 'Event calendar',
        manage: ['events', 'Edit events'],
        fields: [
          title('Event Calendar'),
          text('text', 'Text', 'Select an event to see its time, venue and how to join.', { wide: true }),
        ],
      },
    ],
  },
  {
    id: 'fest',
    label: 'Fest registrations',
    path: '/fest-registrations',
    sections: [
      {
        id: 'top',
        label: 'Page heading',
        pinned: true,
        fields: [
          eyebrow('{fest} · Direct Fest Registrations'),
          title('{fest} Fest Registrations'),
          long('text', 'Text', 'Pick any {fest} event below to read its details and register your team directly.'),
          text('signIn', 'Sign-in link', 'Already registered? Sign in for your slot, WhatsApp group & entry QR', { wide: true }),
        ],
      },
      {
        id: 'form',
        label: 'Events and registration form',
        hint: 'Needed for teams to register, so it cannot be hidden',
        required: true,
        manage: ['dhyuthi', 'Edit fest events'],
        fields: [
          text('title', 'Form heading', 'Team Registration'),
          text('line', 'Line above the name of each event', '{fest} · CBIT IETE Fest'),
          text('rules', 'Rules heading', 'Rules & Guidelines'),
          text('empty', 'Message when no fest events are listed', 'Fest events will be announced here soon.', { wide: true }),
        ],
      },
    ],
  },
  {
    id: 'vault',
    label: 'IETE Vault',
    path: '/vault',
    sections: [
      {
        id: 'shop',
        label: 'Items and notes',
        hint: 'The items themselves cannot be hidden here; hide the whole page instead',
        required: true,
        manage: ['merch', 'Edit Vault merch'],
        fields: [
          text('title', 'Page heading (also on Home)', 'IETE Vault', { wide: true }),
          text('merch', 'First tab', 'Merch'),
          text('ids', 'Second tab', 'IDs'),
          text('merchSearch', 'Search hint for merch', 'Search hoodies, varsity jackets, tees...'),
          text('idsSearch', 'Search hint for IDs', 'Search ID cards, lanyards, holders...'),
          long('guestNote', 'Note for visitors who are not signed in', '**The IETE Vault is for the Executive Board.** The Executive Board is chosen from second-year IETE-ISF members through a recruitment form and an interview. Sign in to see whether you can buy.', { note: 'Put **two stars** around words to make them bold.' }),
          long('memberNote', 'Note for students who are not on the board', '**Only Executive Board members can buy from the Vault.** Accepted IETE-ISF members in their second year can apply for the board from their Student Portal.'),
          long('boardNote', 'Note for board members (merch)', 'Order what you need and collect it from the {desk} desk.'),
          long('boardIdsNote', 'Note for board members (IDs)', 'ID cards are printed with the name, roll number and post on your Executive Board record.'),
          text('pickup', 'Pickup line under every item (an item can have its own)', 'Campus pickup at {desk}', { wide: true }),
        ],
      },
    ],
  },
  {
    id: 'chat',
    label: 'Chat with a student',
    path: '/chat-with-a-student',
    sections: [
      {
        id: 'top',
        label: 'Page heading',
        pinned: true,
        fields: [
          eyebrow('Core Committee & Alumni Directory'),
          title('Chat with a Student or Alumni'),
          long('text', 'Text', 'Pick someone and send them a question about core placements, internships, MS/GATE, or joining an IETE wing. You get a private chat on this website.'),
          text('button', 'Button', 'Add Your Profile'),
          text('chats', 'Button to your chats', 'My Chats'),
        ],
      },
      {
        id: 'people',
        label: 'People',
        hint: 'Everyone in the student directory',
        manage: ['directory', 'Edit people'],
        fields: [
          text('search', 'Search hint', 'Search name, VLSI, GATE, PCB...'),
          text('message', 'Button on each person', 'Send Message'),
          text('away', 'Instead of the button: on a break', 'Taking a break'),
          text('full', 'Instead of the button: enough questions today', 'Full for today'),
          text('soon', 'Line above the list while no student has joined the chat', 'Chats open here soon. Until then, visit us at the {desk}.', { wide: true }),
        ],
      },
      {
        id: 'window',
        label: 'Chat window',
        hint: 'Words inside the private chats',
        fixed: true,
        manage: ['chats', 'Chat rules and ready replies'],
        fields: [
          text('signInTitle', 'Signing in: heading', 'Sign in to chat'),
          long('signInText', 'Signing in: text', 'We send a 6-digit code to your email, so everyone here is a real person. No password needed.'),
          text('firstTitle', 'First message: heading', 'Ask {name} a question', { tokens: ['name'] }),
          long('firstText', 'First message: text', 'You can send one message now. Once {name} replies, you can chat freely.', { tokens: ['name'] }),
          long('safety', 'First message: line under the box', 'Be kind, and never share passwords, OTPs or bank details. Only the two of you can read this chat, unless one of you reports it to the IETE team.'),
          long('waiting', 'After sending', 'Your message was sent. You can write more once {name} replies, and we will email you when that happens.', { tokens: ['name'] }),
          long('declined', 'When the student cannot answer', '{name} cannot take this question right now. Please ask someone else on the page.', { tokens: ['name'] }),
          text('alertsTitle', 'Notifications: heading', 'Get a pop-up when someone writes to you', { wide: true }),
          long('alertsText', 'Notifications: text', 'It works like your other chat apps, even when this website is closed. You can turn it off at any time.'),
          text('welcomeTitle', 'Welcome for a listed student: heading', 'Hi {name}, people would like to ask you questions', { wide: true, tokens: ['name'] }),
          items('welcomeList', 'Welcome for a listed student: promises', 'line', [text('text', 'Line', '', { required: true, wide: true })], [
            { id: 'w1', text: 'Your email and phone number are never shown.' },
            { id: 'w2', text: 'A new person can send you one message. They can write again only if you reply.' },
            { id: 'w3', text: 'Say "Not now", block anyone or take a break at any time. They are not told that you blocked them.' },
          ]),
        ],
      },
      {
        id: 'tab',
        label: 'Side tab on every page',
        hint: 'The blue tab at the right edge of the screen',
        fixed: true,
        canHide: true,
        fields: [
          text('label', 'Words on the tab', 'Chat with a Student'),
          text('mine', 'Words on the tab for people who already chat', 'My Chats'),
        ],
      },
    ],
  },
  {
    id: 'gallery',
    label: 'Photo gallery',
    path: '/gallery',
    sections: [
      {
        id: 'top',
        label: 'Page heading',
        pinned: true,
        fields: [
          eyebrow('Photo Gallery'),
          title('Moments from Our Events'),
          long('text', 'Text', 'Open an album to see its photos.'),
        ],
      },
      {
        id: 'albums',
        label: 'Albums',
        required: true,
        manage: ['albums', 'Edit photo albums'],
        fields: [text('empty', 'Message when there are no albums', 'Photos will be added here soon.', { wide: true })],
      },
    ],
  },
];

/** Words used in more than one place, or outside the normal pages. Shown under Pages → Other texts. */
export const SHARED_TEXTS = [
  {
    id: 'footer',
    label: 'Footer texts',
    hint: 'Name, description and last line at the bottom of every page',
    fields: [
      text('name', 'Name', 'CBIT IETE Student Forum'),
      text('line', 'Line under the name', 'The Institution of Electronics & Telecommunication Engineers'),
      long('text', 'Description', 'Official student chapter at Chaitanya Bharathi Institute of Technology, advancing VLSI, IoT, RF communications, and peer-led hardware innovation.'),
      text('affiliation', 'Affiliation', 'Affiliated to IETE Hyderabad Centre & IETE New Delhi', { wide: true }),
      text('copyright', 'Copyright line (the year is added)', 'IETE Student Forum (ISF) · CBIT Hyderabad. All rights reserved.', { wide: true }),
      text('motto', 'Last line ({motto} is the motto from the Home page)', '{motto} · CBIT Student Chapter', { wide: true }),
      text('joinEyebrow', 'Join strip: small heading', 'CBIT · IETE STUDENT FORUM'),
      text('joinTitle', 'Join strip: heading', 'Join CBIT IETE & Connect with Our ECE Community'),
      text('joinButton1', 'Join strip: first button', 'Take ISF Membership'),
      text('joinButton2', 'Join strip: second button', 'Chat with a Student'),
    ],
  },
  {
    id: 'portal',
    label: 'Login and student portal',
    hint: 'Words on the login screen and inside the portal',
    fields: [
      text('eyebrow', 'Login: small heading', 'CBIT IETE · Student & Member Portal', { wide: true }),
      text('signInTitle', 'Login: sign-in heading', 'Student & Member Login'),
      text('signUpTitle', 'Login: sign-up heading', 'Create Student Account'),
      long('signInText', 'Login: sign-in text', 'Enter your email or roll number to sign in.'),
      long('signUpText', 'Login: sign-up text', 'Create your account using your email and roll number.'),
      text('joinTitle', 'Portal: heading for non-members', 'Not an IETE-ISF member yet?', { wide: true }),
      long('joinText', 'Portal: text for non-members', 'Get free or discounted entry to future CBIT IETE fest events, priority access to VLSI/IoT lab hardware, and an official student membership ID.'),
      text('joinButton', 'Portal: button for non-members', 'Explore Membership'),
      long('help', 'Portal: help line at the end', 'If you used another email, sign in with that one or ask the IETE desk at the {desk} to update it.'),
    ],
  },
  {
    id: 'confirm',
    label: 'Confirmation page',
    hint: 'Shown right after a student registers, applies or orders',
    fields: [
      text('membershipBadge', 'Membership: small heading', 'Membership Application Submitted'),
      text('membershipTitle', 'Membership: heading', 'Welcome to CBIT IETE–ISF!'),
      long('membershipHint', 'Membership: what to do next', 'IETE headquarters decides on your application, which can take about a month. Check your Student Portal for the decision and your digital membership pass.'),
      text('orderBadge', 'Vault order: small heading', 'IETE Vault Order Confirmed'),
      text('orderTitle', 'Vault order: heading', 'Your order is confirmed!'),
      text('orderPickup', 'Vault order: pickup place', 'Pickup at CBIT {desk} — IETE Desk', { wide: true }),
      long('orderHint', 'Vault order: what to do next', 'Show your Order ID inside the Student Portal when collecting your order at the campus desk.'),
      text('groupsTitle', 'Groups heading', 'Join Groups & Important Links'),
      text('infoTitle', 'Instructions heading', 'Important Information & Next Steps'),
      long('groupsText', 'Groups text', 'All schedules, announcements, venue updates, and coordinator help are shared through these official links.'),
    ],
  },
  {
    id: 'email',
    label: 'Emails to students',
    hint: 'Subject and opening lines; the order or registration details are added below them',
    fields: [
      text('orderSubject', 'Vault order: subject', 'Order Confirmed: {id} — CBIT IETE Merch', { wide: true, tokens: ['id'] }),
      long('orderText', 'Vault order: opening lines', 'Thank you for supporting CBIT IETE! Show your Order ID at the {desk} IETE Desk to collect your items.'),
      text('memberSubject', 'Membership: subject', 'Welcome to CBIT IETE-ISF — {id}', { wide: true, tokens: ['id'] }),
      long('memberText', 'Membership: opening lines', 'Your IETE Student Forum membership is now active. Save this email as your digital membership pass.'),
      text('festSubject', 'Event registration: subject', 'Fest Pass Confirmed: {id} — {event}', { wide: true, tokens: ['id', 'event'] }),
      long('festText', 'Event registration: opening lines', 'Your team is registered! Show your Pass Code {id} at the event check-in desk.', { tokens: ['id', 'event'] }),
      text('acceptedSubject', 'Membership accepted: subject', '🎉 Your CBIT IETE-ISF Membership is Active ({id})', { wide: true, tokens: ['id'] }),
      long('acceptedText', 'Membership accepted: opening lines', 'Great news! Your IETE-ISF membership has been accepted by the IETE Head Office and is now active.'),
      text('chatNewSubject', 'New question for a listed student: subject', '{name} has a question for you', { wide: true, tokens: ['name'] }),
      long('chatNewText', 'New question for a listed student: opening lines', 'Someone asked you a question on the CBIT IETE website. Your email and phone number are not shown to them.'),
      text('chatReplySubject', 'New chat message: subject', 'New message from {name}', { wide: true, tokens: ['name'] }),
      long('chatReplyText', 'New chat message: opening lines', 'You have a new message in your chat with {name}. We send one email per chat until you open it.', { tokens: ['name'] }),
      text('chatDeclinedSubject', 'Student chose "Not now": subject', '{name} cannot answer right now', { wide: true, tokens: ['name'] }),
      long('chatDeclinedText', 'Student chose "Not now": opening lines', '{name} cannot take your question right now. Please ask someone else on the Chat with a Student page. Others there will be happy to help.', { tokens: ['name'] }),
      text('chatInviteSubject', 'Invitation to a listed student: subject', '{name}, students would like to ask you questions', { wide: true, tokens: ['name'] }),
      long('chatInviteText', 'Invitation to a listed student: opening lines', 'Hi {name}, you are listed on the Chat with a Student page of CBIT IETE. Tap the button to start receiving questions. Your email and phone number stay private, and you can take a break or block anyone at any time.', { tokens: ['name'] }),
      text('feedbackSubject', 'Feedback after an event: subject', 'How was {event}?', { wide: true, tokens: ['event'] }),
      long('feedbackText', 'Feedback after an event: opening lines', 'Thank you for taking part in {event}. Please tell us how it was. It takes about a minute and helps us make the next event better.', { tokens: ['event'] }),
      long('signature', 'Last line of every email', 'Chaitanya Bharathi Institute of Technology, Hyderabad'),
    ],
  },
];

/** "home.about.title" -> field */
export const TEXT_FIELDS = new Map([
  ...PAGES.flatMap((page) => page.sections.flatMap((s) => s.fields.map((f) => [`${page.id}.${s.id}.${f.key}`, f]))),
  ...SHARED_TEXTS.flatMap((s) => s.fields.map((f) => [`shared.${s.id}.${f.key}`, f])),
]);

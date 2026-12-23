import React from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Wrench,
  Zap,
  Cpu,
  Building2,
  Users,
  Sparkles,
} from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import WelcomeSection from '../components/WelcomeSection';
import ScrollRevealText from '../components/ScrollRevealText';
import ScrollRevealImage from '../components/ScrollRevealImage';
import AboutManifesto from '../components/AboutManifesto';

const INITIATIVES = [
  {
    label: 'Hands-on Technical Workshops',
    text: 'Participate in practical workshops, including PCB design and other hardware-oriented activities, along with collaborative initiatives such as OUCE interactions.',
  },
  {
    label: 'Industry Expert Sessions',
    text: 'Interact with professionals and experts from the telecommunications, VLSI and semiconductor industries.',
  },
  {
    label: 'Technical Events & Competitions',
    text: "Explore hardware and software prototyping through events such as Aavishkar, IETE Students' Day celebrations and other technical activities.",
  },
  {
    label: 'Career Guidance & Mentorship',
    text: 'Gain insights into core placements, GATE preparation, higher education and MS opportunities through expert sessions and alumni interactions.',
  },
];

const MISSION_POINTS = [
  'Encourage hands-on learning through technical projects and practical applications.',
  'Promote interdisciplinary collaboration among students from different engineering branches.',
  'Organize workshops, technical sessions, hackathons and knowledge-sharing activities.',
  'Connect students with industry professionals, experts and alumni.',
  'Develop leadership, teamwork, communication and problem-solving skills.',
  'Create opportunities to explore emerging technologies and innovative ideas.',
];

const ACTIVITIES = [
  {
    num: '01',
    icon: Wrench,
    title: 'Workshops & Technical Sessions',
    body: 'Hands-on workshops, expert talks, seminars and technical sessions help students gain practical exposure, understand industry trends and learn about emerging technologies.',
  },
  {
    num: '02',
    icon: Zap,
    title: 'Hackathons & Technical Events',
    body: 'Technical competitions, ideathons, hackathons and interactive challenges encourage creativity, innovation, critical thinking and problem-solving.',
  },
  {
    num: '03',
    icon: Cpu,
    title: 'Technical Project Wings',
    body: 'Specialized project wings provide students with opportunities to explore domains such as Embedded Systems and IoT, Communication Systems and VLSI through practical projects, experimentation and collaborative development.',
  },
  {
    num: '04',
    icon: Building2,
    title: 'Industrial Exposure',
    body: 'Industrial visits and interactions with professionals provide insights into real-world engineering practices, technologies and workplace environments.',
  },
  {
    num: '05',
    icon: Users,
    title: 'Alumni & Industry Connect',
    body: 'Interactions with alumni, industry experts and experienced professionals help students gain guidance, mentorship and valuable career insights.',
  },
  {
    num: '06',
    icon: Sparkles,
    title: 'Fest Arenas & Student Activities',
    body: 'Technical fest events, project exhibitions, interactive games and creative challenges provide students with opportunities to showcase their talents and participate beyond academics.',
  },
];

const BRANCHES = [
  {
    code: 'ECE',
    title: 'Electronics & Communication Engineering (ECE)',
    body: 'Contributing to communication systems, signal processing, embedded technologies and electronic design.',
  },
  {
    code: 'EVL',
    title: 'Electronics & VLSI Design (EVL)',
    body: 'Exploring semiconductor devices, digital design, chip design and integrated circuits.',
  },
  {
    code: 'CSE',
    title: 'Computer Science & Engineering (CSE)',
    body: 'Contributing through programming, software development, AI/ML and computational solutions.',
  },
  {
    code: 'EEE',
    title: 'Electrical & Electronics Engineering (EEE)',
    body: 'Bringing expertise in electrical systems, power electronics, control systems and automation.',
  },
  {
    code: 'IT',
    title: 'Information Technology (IT)',
    body: 'Supporting software technologies, data-driven applications, networking and digital solutions.',
  },
  {
    code: 'Allied',
    title: 'Other Allied Branches',
    body: 'Adding diverse technical perspectives, interdisciplinary ideas and innovative approaches to collaborative projects.',
  },
];

export default function AboutPage() {
  const { siteData } = useSiteData();
  const { aboutConfig } = siteData;
  const mottoSanskrit = String(aboutConfig.mottoSanskrit ?? '').trim();
  const mottoEnglish = String(aboutConfig.mottoEnglish ?? '').trim();

  return (
    <div className="abt-page">
      <WelcomeSection />

      {/* 01 · Overview */}
      <section className="abt-section abt-section--white">
        <div className="abt-container">
          <div className="abt-overview-grid">
            <div>
              <div className="abt-head">
                <p className="abt-eyebrow">01 · Overview</p>
                <ScrollRevealText
                  as="h2"
                  variant="undissolve"
                  tone="navy"
                  className="abt-heading"
                >
                  IETE-ISF CBIT
                </ScrollRevealText>
                <span className="abt-rule" aria-hidden="true" />
              </div>

              <div className="abt-prose">
                <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body">
                  The Institution of Electronics and Telecommunication Engineers (IETE) Student Forum at Chaitanya Bharathi Institute of Technology (CBIT), Hyderabad, functions under the Department of Electronics and Communication Engineering (ECE).
                </ScrollRevealText>
                <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body">
                  IETE–ISF CBIT is a student-driven technical forum dedicated to fostering innovation, technical excellence and collaborative learning. It provides a platform for students to explore emerging technologies, develop practical skills and transform their ideas into meaningful projects.
                </ScrollRevealText>
                <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body">
                  While rooted in Electronics and Communication Engineering, the forum welcomes students from various disciplines, including ECE, Electronics and VLSI Design (EVL), Computer Science and Engineering (CSE), Electrical and Electronics Engineering (EEE), Information Technology (IT) and other allied branches.
                </ScrollRevealText>
                <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body">
                  By bringing together students with diverse technical interests and perspectives, IETE–ISF CBIT encourages interdisciplinary collaboration and creates an environment where knowledge, creativity and innovation come together.
                </ScrollRevealText>
              </div>
            </div>

            <aside className="abt-identity-card">
              <div className="abt-identity-top">
                <ScrollRevealImage className="abt-identity-logo-wrap">
                  <img
                    src="/IETE_Logo.png"
                    alt="IETE Official Logo"
                    className="abt-identity-logo"
                  />
                </ScrollRevealImage>

                {(mottoSanskrit || mottoEnglish) && (
                  <div>
                    <ScrollRevealText
                      as="div"
                      variant="unblur-fade"
                      tone="blue"
                      className="abt-motto-label"
                    >
                      Official Motto
                    </ScrollRevealText>
                    {mottoSanskrit && (
                      <div className="abt-motto-sanskrit">{mottoSanskrit}</div>
                    )}
                    {mottoEnglish && (
                      <div className="abt-motto-english">&ldquo;{mottoEnglish}&rdquo;</div>
                    )}
                  </div>
                )}
              </div>

              <dl className="abt-meta-list">
                <div className="abt-meta-row">
                  <dt className="abt-meta-key">Institution</dt>
                  <dd className="abt-meta-val">CBIT, Gandipet</dd>
                </div>
                <div className="abt-meta-row">
                  <dt className="abt-meta-key">Department</dt>
                  <dd className="abt-meta-val">Dept. of ECE</dd>
                </div>
                <div className="abt-meta-row">
                  <dt className="abt-meta-key">Centre</dt>
                  <dd className="abt-meta-val">IETE Hyderabad</dd>
                </div>
              </dl>

              <div className="abt-actions">
                <Link to="/membership" className="abt-btn abt-btn--primary">
                  Take Membership
                </Link>
                <Link to="/chat-with-a-student" className="abt-btn abt-btn--outline">
                  Meet Core &amp; Alumni
                </Link>
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* 02 · Purpose */}
      <section className="abt-section abt-section--tint abt-section--divided">
        <div className="abt-container">
          <div className="abt-head abt-head--wide">
            <p className="abt-eyebrow">02 · Purpose</p>
            <ScrollRevealText
              as="h2"
              variant="undissolve"
              tone="navy"
              className="abt-heading"
            >
              Bridging Academics &amp; Real Hardware Engineering
            </ScrollRevealText>
            <span className="abt-rule" aria-hidden="true" />
          </div>

          <div className="abt-prose">
            <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body">
              The Institution of Electronics and Telecommunication Engineers (IETE) is one of India&apos;s leading professional societies dedicated to the advancement of Electronics, Telecommunications and Information Technology. It promotes technical education, professional development, research and innovation through various academic and industry-oriented initiatives.
            </ScrollRevealText>
            <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body">
              At Chaitanya Bharathi Institute of Technology (CBIT), Hyderabad, the IETE Student Forum (ISF) carries forward this vision by creating opportunities for undergraduate students to connect theoretical knowledge with practical engineering applications. While primarily rooted in Electronics and Communication Engineering, the forum welcomes students from allied engineering disciplines, encouraging interdisciplinary learning and collaboration.
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="abt-body abt-body--lead"
            >
              Through its initiatives, IETE–ISF CBIT provides students with opportunities to:
            </ScrollRevealText>
          </div>

          <ul className="abt-initiatives-grid">
            {INITIATIVES.map((item) => (
              <li key={item.label} className="abt-initiative-card">
                <div className="abt-icon-badge" aria-hidden="true">
                  <CheckCircle2 size={18} />
                </div>
                <div className="abt-initiative-content">
                  <ScrollRevealText
                    as="h3"
                    variant="unblur-fade"
                    tone="navy"
                    className="abt-subheading"
                  >
                    {item.label}
                  </ScrollRevealText>
                  <p className="abt-card-text">{item.text}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="abt-callout">
            <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body">
              Through these initiatives, the forum strives to transform classroom learning into practical experience and prepare students to meet the challenges of an evolving technological landscape.
            </ScrollRevealText>
          </div>
        </div>
      </section>

      {/* 03 · Vision */}
      <section className="abt-section abt-section--white abt-section--divided">
        <div className="abt-container">
          <div className="abt-split-grid">
            <div className="abt-head">
              <p className="abt-eyebrow">03 · Vision</p>
              <ScrollRevealText
                as="h2"
                variant="undissolve"
                tone="navy"
                className="abt-heading"
              >
                Our Vision
              </ScrollRevealText>
              <span className="abt-rule" aria-hidden="true" />
            </div>

            <div className="abt-split-body">
              <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body">
                To establish IETE–ISF CBIT as a vibrant, inclusive and innovation-driven technical community that inspires students to explore emerging technologies, think creatively and develop solutions to real-world engineering challenges.
              </ScrollRevealText>
              <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body">
                We envision creating an environment where students from diverse engineering disciplines come together to exchange knowledge, collaborate on innovative ideas and transform their technical interests into practical achievements. Through continuous learning, industry exposure and interdisciplinary engagement, we aspire to nurture future-ready engineers equipped with the technical competence, creativity and confidence to contribute meaningfully to technological advancement and society.
              </ScrollRevealText>
            </div>
          </div>
        </div>
      </section>

      {/* 04 · Mission */}
      <section className="abt-section abt-section--tint abt-section--divided">
        <div className="abt-container">
          <div className="abt-split-grid">
            <div className="abt-head">
              <p className="abt-eyebrow">04 · Mission</p>
              <ScrollRevealText
                as="h2"
                variant="undissolve"
                tone="navy"
                className="abt-heading"
              >
                Our Mission
              </ScrollRevealText>
              <span className="abt-rule" aria-hidden="true" />
              <ScrollRevealText
                as="p"
                variant="unblur-grow"
                tone="slate"
                className="abt-mission-intro"
              >
                Our mission is to bridge the gap between academic learning and practical engineering by providing students with opportunities to:
              </ScrollRevealText>
            </div>

            <div className="abt-split-body">
              <ul className="abt-mission-grid">
                {MISSION_POINTS.map((pt, idx) => (
                  <li key={pt} className="abt-mission-card">
                    <div className="abt-mission-top">
                      <CheckCircle2 className="abt-mission-icon" aria-hidden="true" />
                      <span className="abt-index">{String(idx + 1).padStart(2, '0')}</span>
                    </div>
                    <p className="abt-mission-text">{pt}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 05 · Activities */}
      <section className="abt-section abt-section--white abt-section--divided">
        <div className="abt-container">
          <div className="abt-head">
            <p className="abt-eyebrow">05 · Activities</p>
            <ScrollRevealText
              as="h2"
              variant="undissolve"
              tone="navy"
              className="abt-heading"
            >
              What IETE does
            </ScrollRevealText>
            <span className="abt-rule" aria-hidden="true" />
          </div>

          <div className="abt-cards-3">
            {ACTIVITIES.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="abt-feature-card">
                  <div className="abt-feature-top">
                    <div className="abt-feature-icon" aria-hidden="true">
                      <Icon size={19} />
                    </div>
                    <span className="abt-index">{item.num}</span>
                  </div>
                  <ScrollRevealText
                    as="h3"
                    variant="unblur-fade"
                    tone="navy"
                    className="abt-subheading"
                  >
                    {item.title}
                  </ScrollRevealText>
                  <p className="abt-card-text">{item.body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 06 · Community */}
      <section className="abt-section abt-section--tint abt-section--divided">
        <div className="abt-container">
          <div className="abt-head abt-head--wide">
            <p className="abt-eyebrow">06 · Community</p>
            <ScrollRevealText
              as="h2"
              variant="undissolve"
              tone="navy"
              className="abt-heading"
            >
              A Multidisciplinary Community
            </ScrollRevealText>
            <span className="abt-rule" aria-hidden="true" />
          </div>

          <div className="abt-prose">
            <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body">
              Although IETE–ISF CBIT is established under the Department of ECE, its activities extend beyond a single department. We believe that innovation becomes more meaningful when students from different engineering backgrounds come together.
            </ScrollRevealText>
            <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body">
              Students from various branches bring their own perspectives, technical knowledge and problem-solving approaches, contributing to a collaborative learning environment.
            </ScrollRevealText>
          </div>

          <div className="abt-cards-3">
            {BRANCHES.map((branch) => (
              <div key={branch.title} className="abt-branch-card">
                <span className="abt-branch-badge">{branch.code}</span>
                <ScrollRevealText
                  as="h3"
                  variant="unblur-fade"
                  tone="navy"
                  className="abt-subheading"
                >
                  {branch.title}
                </ScrollRevealText>
                <p className="abt-card-text">{branch.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 07 · Beyond Technical Learning */}
      <section className="abt-section abt-section--white abt-section--divided">
        <div className="abt-container">
          <div className="abt-split-grid">
            <div className="abt-head">
              <p className="abt-eyebrow">07 · Beyond</p>
              <ScrollRevealText
                as="h2"
                variant="undissolve"
                tone="navy"
                className="abt-heading"
              >
                Beyond Technical Learning
              </ScrollRevealText>
              <span className="abt-rule" aria-hidden="true" />
            </div>

            <div className="abt-split-body">
              <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body">
                At IETE–ISF CBIT, we believe that engineering education extends beyond technical knowledge and classroom learning. We encourage students to take initiative, embrace responsibilities and actively participate in activities that contribute to their overall development.
              </ScrollRevealText>
              <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body">
                Through organizing events, collaborating with teams, interacting with professionals and taking part in various initiatives, students get opportunities to develop essential skills such as leadership, communication, teamwork, time management and problem-solving.
              </ScrollRevealText>
              <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body">
                We strive to create an environment where students not only grow technically but also build the confidence, creativity and professional skills needed to navigate their future careers.
              </ScrollRevealText>
            </div>
          </div>
        </div>
      </section>

      <AboutManifesto />
    </div>
  );
}

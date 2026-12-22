import React from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { useSiteData } from '../context/SiteDataContext';
import WelcomeSection from '../components/WelcomeSection';
import ScrollRevealText from '../components/ScrollRevealText';
import ScrollRevealImage from '../components/ScrollRevealImage';

export default function AboutPage() {
  const { siteData } = useSiteData();
  const { aboutConfig } = siteData;

  return (
    <div className="bg-white">
      <WelcomeSection />

      <section className="py-20 sm:py-24">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-7 space-y-6">
            <ScrollRevealText
              as="h2"
              variant="undissolve"
              tone="navy"
              className="font-display font-extrabold text-2xl sm:text-3xl text-iete-950"
            >
              IETE-ISF CBIT
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 leading-relaxed text-base"
            >
              The Institution of Electronics and Telecommunication Engineers (IETE) Student Forum at Chaitanya Bharathi Institute of Technology (CBIT), Hyderabad, functions under the Department of Electronics and Communication Engineering (ECE).
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 leading-relaxed text-base"
            >
              IETE–ISF CBIT is a student-driven technical forum dedicated to fostering innovation, technical excellence and collaborative learning. It provides a platform for students to explore emerging technologies, develop practical skills and transform their ideas into meaningful projects.
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 leading-relaxed text-base"
            >
              While rooted in Electronics and Communication Engineering, the forum welcomes students from various disciplines, including ECE, Electronics and VLSI Design (EVL), Computer Science and Engineering (CSE), Electrical and Electronics Engineering (EEE), Information Technology (IT) and other allied branches.
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 leading-relaxed text-base"
            >
              By bringing together students with diverse technical interests and perspectives, IETE–ISF CBIT encourages interdisciplinary collaboration and creates an environment where knowledge, creativity and innovation come together.
            </ScrollRevealText>

            <ScrollRevealText
              as="h2"
              variant="undissolve"
              tone="navy"
              className="font-display font-extrabold text-2xl sm:text-3xl text-iete-950 pt-6 border-t border-slate-100"
            >
              Bridging Academics & Real Hardware Engineering
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 leading-relaxed text-base"
            >
              The Institution of Electronics and Telecommunication Engineers (IETE) is one of India&apos;s leading professional societies dedicated to the advancement of Electronics, Telecommunications and Information Technology. It promotes technical education, professional development, research and innovation through various academic and industry-oriented initiatives.
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 leading-relaxed text-base"
            >
              At Chaitanya Bharathi Institute of Technology (CBIT), Hyderabad, the IETE Student Forum (ISF) carries forward this vision by creating opportunities for undergraduate students to connect theoretical knowledge with practical engineering applications. While primarily rooted in Electronics and Communication Engineering, the forum welcomes students from allied engineering disciplines, encouraging interdisciplinary learning and collaboration.
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 leading-relaxed text-base"
            >
              Through its initiatives, IETE–ISF CBIT provides students with opportunities to:
            </ScrollRevealText>

            <ul className="space-y-3 pt-1">
              {[
                {
                  label: 'Hands-on Technical Workshops:',
                  text: 'Participate in practical workshops, including PCB design and other hardware-oriented activities, along with collaborative initiatives such as OUCE interactions.',
                },
                {
                  label: 'Industry Expert Sessions:',
                  text: 'Interact with professionals and experts from the telecommunications, VLSI and semiconductor industries.',
                },
                {
                  label: 'Technical Events & Competitions:',
                  text: "Explore hardware and software prototyping through events such as Aavishkar, IETE Students' Day celebrations and other technical activities.",
                },
                {
                  label: 'Career Guidance & Mentorship:',
                  text: 'Gain insights into core placements, GATE preparation, higher education and MS opportunities through expert sessions and alumni interactions.',
                },
              ].map((item) => (
                <li key={item.label} className="flex items-start gap-3 text-sm text-slate-700 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 text-iete-600 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-iete-950">{item.label}</strong> {item.text}
                  </span>
                </li>
              ))}
            </ul>

            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 leading-relaxed text-base pt-1"
            >
              Through these initiatives, the forum strives to transform classroom learning into practical experience and prepare students to meet the challenges of an evolving technological landscape.
            </ScrollRevealText>
          </div>

          <div className="lg:col-span-5 rounded-2xl bg-iete-50 border border-slate-200/80 p-8 space-y-6">
            <div className="flex items-center gap-4">
              <ScrollRevealImage className="w-16 h-16 shrink-0">
                <img
                  src="/IETE_Logo.png"
                  alt="IETE Official Logo"
                  className="w-16 h-16 object-contain"
                />
              </ScrollRevealImage>
              {(String(aboutConfig.mottoSanskrit ?? '').trim() || String(aboutConfig.mottoEnglish ?? '').trim()) && (
                <div>
                  <ScrollRevealText
                    as="div"
                    variant="unblur-fade"
                    tone="blue"
                    className="text-xs font-mono-tech text-iete-600 font-bold uppercase"
                  >
                    Official Motto
                  </ScrollRevealText>
                  {String(aboutConfig.mottoSanskrit ?? '').trim() && (
                    <div className="font-display font-bold text-xl text-iete-950">
                      {aboutConfig.mottoSanskrit}
                    </div>
                  )}
                  {String(aboutConfig.mottoEnglish ?? '').trim() && (
                    <div className="text-xs text-slate-500 italic">
                      &ldquo;{aboutConfig.mottoEnglish}&rdquo;
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-3 text-sm border-t border-slate-200 pt-5 text-slate-600">
              <div className="flex justify-between gap-4">
                <span>Institution</span>
                <span className="font-semibold text-iete-950">CBIT, Gandipet</span>
              </div>
              <div className="flex justify-between gap-4">
                <span>Department</span>
                <span className="font-semibold text-iete-950">Dept. of ECE</span>
              </div>
              <div className="flex justify-between gap-4">
                <span>Centre</span>
                <span className="font-semibold text-iete-950">IETE Hyderabad</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/membership"
                className="px-4 py-2.5 rounded-lg bg-iete-600 hover:bg-iete-700 text-white text-xs font-semibold"
              >
                Take Membership
              </Link>
              <Link
                to="/chat-with-a-student"
                className="px-4 py-2.5 rounded-lg border border-slate-300 text-slate-800 hover:bg-white text-xs font-semibold"
              >
                Meet Core &amp; Alumni
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Our Vision */}
      <section className="py-16 sm:py-20 bg-iete-50 border-t border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-4">
            <ScrollRevealText
              as="h2"
              variant="undissolve"
              tone="navy"
              className="font-display font-extrabold text-3xl text-iete-950"
            >
              Our Vision
            </ScrollRevealText>
          </div>
          <div className="lg:col-span-8 space-y-4">
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 leading-relaxed text-base"
            >
              To establish IETE–ISF CBIT as a vibrant, inclusive and innovation-driven technical community that inspires students to explore emerging technologies, think creatively and develop solutions to real-world engineering challenges.
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 leading-relaxed text-base"
            >
              We envision creating an environment where students from diverse engineering disciplines come together to exchange knowledge, collaborate on innovative ideas and transform their technical interests into practical achievements. Through continuous learning, industry exposure and interdisciplinary engagement, we aspire to nurture future-ready engineers equipped with the technical competence, creativity and confidence to contribute meaningfully to technological advancement and society.
            </ScrollRevealText>
          </div>
        </div>
      </section>

      {/* Our Mission */}
      <section className="py-16 sm:py-20 bg-white border-t border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-4 space-y-3">
            <ScrollRevealText
              as="h2"
              variant="undissolve"
              tone="navy"
              className="font-display font-extrabold text-3xl text-iete-950"
            >
              Our Mission
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 leading-relaxed text-base"
            >
              Our mission is to bridge the gap between academic learning and practical engineering by providing students with opportunities to:
            </ScrollRevealText>
          </div>
          <div className="lg:col-span-8">
            <ul className="grid sm:grid-cols-2 gap-4">
              {[
                'Encourage hands-on learning through technical projects and practical applications.',
                'Promote interdisciplinary collaboration among students from different engineering branches.',
                'Organize workshops, technical sessions, hackathons and knowledge-sharing activities.',
                'Connect students with industry professionals, experts and alumni.',
                'Develop leadership, teamwork, communication and problem-solving skills.',
                'Create opportunities to explore emerging technologies and innovative ideas.',
              ].map((pt) => (
                <li
                  key={pt}
                  className="flex items-start gap-3 rounded-xl bg-iete-50 border border-slate-200/80 p-5 text-sm text-slate-700 leading-relaxed"
                >
                  <CheckCircle2 className="w-4 h-4 text-iete-600 shrink-0 mt-0.5" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* What IETE does */}
      <section className="py-16 sm:py-20 bg-iete-50 border-t border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <ScrollRevealText
            as="h2"
            variant="undissolve"
            tone="navy"
            className="font-display font-extrabold text-3xl text-iete-950"
          >
            What IETE does
          </ScrollRevealText>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                title: 'Workshops & Technical Sessions',
                body: 'Hands-on workshops, expert talks, seminars and technical sessions help students gain practical exposure, understand industry trends and learn about emerging technologies.',
              },
              {
                title: 'Hackathons & Technical Events',
                body: 'Technical competitions, ideathons, hackathons and interactive challenges encourage creativity, innovation, critical thinking and problem-solving.',
              },
              {
                title: 'Technical Project Wings',
                body: 'Specialized project wings provide students with opportunities to explore domains such as Embedded Systems and IoT, Communication Systems and VLSI through practical projects, experimentation and collaborative development.',
              },
              {
                title: 'Industrial Exposure',
                body: 'Industrial visits and interactions with professionals provide insights into real-world engineering practices, technologies and workplace environments.',
              },
              {
                title: 'Alumni & Industry Connect',
                body: 'Interactions with alumni, industry experts and experienced professionals help students gain guidance, mentorship and valuable career insights.',
              },
              {
                title: 'Fest Arenas & Student Activities',
                body: 'Technical fest events, project exhibitions, interactive games and creative challenges provide students with opportunities to showcase their talents and participate beyond academics.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="bg-white rounded-xl border border-slate-200/80 p-7 space-y-2.5"
              >
                <ScrollRevealText
                  as="h3"
                  variant="unblur-fade"
                  tone="navy"
                  className="font-display font-bold text-lg text-iete-950"
                >
                  {item.title}
                </ScrollRevealText>
                <p className="text-sm text-slate-600 leading-relaxed">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* A Multidisciplinary Community */}
      <section className="py-16 sm:py-20 bg-white border-t border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-3xl space-y-4">
            <ScrollRevealText
              as="h2"
              variant="undissolve"
              tone="navy"
              className="font-display font-extrabold text-3xl text-iete-950"
            >
              A Multidisciplinary Community
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 leading-relaxed text-base"
            >
              Although IETE–ISF CBIT is established under the Department of ECE, its activities extend beyond a single department. We believe that innovation becomes more meaningful when students from different engineering backgrounds come together.
            </ScrollRevealText>
            <ScrollRevealText
              as="p"
              variant="unblur-grow"
              tone="slate"
              className="text-slate-600 leading-relaxed text-base"
            >
              Students from various branches bring their own perspectives, technical knowledge and problem-solving approaches, contributing to a collaborative learning environment.
            </ScrollRevealText>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                title: 'Electronics & Communication Engineering (ECE)',
                body: 'Contributing to communication systems, signal processing, embedded technologies and electronic design.',
              },
              {
                title: 'Electronics & VLSI Design (EVL)',
                body: 'Exploring semiconductor devices, digital design, chip design and integrated circuits.',
              },
              {
                title: 'Computer Science & Engineering (CSE)',
                body: 'Contributing through programming, software development, AI/ML and computational solutions.',
              },
              {
                title: 'Electrical & Electronics Engineering (EEE)',
                body: 'Bringing expertise in electrical systems, power electronics, control systems and automation.',
              },
              {
                title: 'Information Technology (IT)',
                body: 'Supporting software technologies, data-driven applications, networking and digital solutions.',
              },
              {
                title: 'Other Allied Branches',
                body: 'Adding diverse technical perspectives, interdisciplinary ideas and innovative approaches to collaborative projects.',
              },
            ].map((branch) => (
              <div
                key={branch.title}
                className="rounded-xl bg-iete-50 border border-slate-200/80 p-6 space-y-2"
              >
                <ScrollRevealText
                  as="h3"
                  variant="unblur-fade"
                  tone="navy"
                  className="font-display font-bold text-base text-iete-950"
                >
                  {branch.title}
                </ScrollRevealText>
                <p className="text-sm text-slate-600 leading-relaxed">{branch.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

import React from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { useSiteData, useText } from '../context/SiteDataContext';
import WelcomeSection from '../components/WelcomeSection';
import ScrollRevealText from '../components/ScrollRevealText';
import ScrollRevealImage from '../components/ScrollRevealImage';
import AboutManifesto from '../components/AboutManifesto';
import SiteIcon from '../components/SiteIcon';
import SiteLogo from '../components/SiteLogo';
import PageSections from '../components/blocks/PageSections';

/** Section heading with the short blue line under it. */
function Head({ id, wide, children }) {
  const t = useText();
  return (
    <div className={`abt-head${wide ? ' abt-head--wide' : ''}`}>
      {t(`about.${id}.eyebrow`) && <p className="abt-eyebrow">{t(`about.${id}.eyebrow`)}</p>}
      <ScrollRevealText as="h2" variant="undissolve" tone="navy" className="abt-heading">
        {t(`about.${id}.title`)}
      </ScrollRevealText>
      <span className="abt-rule" aria-hidden="true" />
      {children}
    </div>
  );
}

function Paragraphs({ id }) {
  return useText()
    .paragraphs(`about.${id}.text`)
    .map((text, i) => (
      <ScrollRevealText key={i} as="p" variant="unblur-grow" tone="slate" className="abt-body">
        {text}
      </ScrollRevealText>
    ));
}

function CardTitle({ children }) {
  return (
    <ScrollRevealText as="h3" variant="unblur-fade" tone="navy" className="abt-subheading">
      {children}
    </ScrollRevealText>
  );
}

export default function AboutPage() {
  const { siteData } = useSiteData();
  const t = useText();
  const { aboutConfig } = siteData;
  const mottoSanskrit = String(aboutConfig.mottoSanskrit ?? '').trim();
  const mottoEnglish = String(aboutConfig.mottoEnglish ?? '').trim();

  const parts = {
    welcome: <WelcomeSection />,

    overview: (
      <section className="abt-section abt-section--white">
        <div className="abt-container">
          <div className="abt-overview-grid">
            <div>
              <Head id="overview" />
              <div className="abt-prose">
                <Paragraphs id="overview" />
              </div>
            </div>

            <aside className="abt-identity-card">
              <div className="abt-identity-top">
                <ScrollRevealImage className="abt-identity-logo-wrap">
                  <SiteLogo alt="IETE Official Logo" className="abt-identity-logo" />
                </ScrollRevealImage>

                {(mottoSanskrit || mottoEnglish) && (
                  <div>
                    <ScrollRevealText as="div" variant="unblur-fade" tone="blue" className="abt-motto-label">
                      {t('about.overview.mottoLabel')}
                    </ScrollRevealText>
                    {mottoSanskrit && <div className="abt-motto-sanskrit">{mottoSanskrit}</div>}
                    {mottoEnglish && <div className="abt-motto-english">&ldquo;{mottoEnglish}&rdquo;</div>}
                  </div>
                )}
              </div>

              <dl className="abt-meta-list">
                {t.list('about.overview.facts').map((fact, i) => (
                  <div key={i} className="abt-meta-row">
                    <dt className="abt-meta-key">{fact.name}</dt>
                    <dd className="abt-meta-val">{fact.value}</dd>
                  </div>
                ))}
              </dl>

              <div className="abt-actions">
                {t('about.overview.button1') && (
                  <Link to="/membership" className="abt-btn abt-btn--primary">
                    {t('about.overview.button1')}
                  </Link>
                )}
                {t('about.overview.button2') && (
                  <Link to="/chat-with-a-student" className="abt-btn abt-btn--outline">
                    {t('about.overview.button2')}
                  </Link>
                )}
              </div>
            </aside>
          </div>
        </div>
      </section>
    ),

    purpose: (
      <section className="abt-section abt-section--tint abt-section--divided">
        <div className="abt-container">
          <Head id="purpose" wide />
          <div className="abt-prose">
            <Paragraphs id="purpose" />
            <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body abt-body--lead">
              {t('about.purpose.listIntro')}
            </ScrollRevealText>
          </div>

          <ul className="abt-initiatives-grid">
            {t.list('about.purpose.list').map((item, i) => (
              <li key={i} className="abt-initiative-card">
                <div className="abt-icon-badge" aria-hidden="true">
                  <CheckCircle2 size={18} />
                </div>
                <div className="abt-initiative-content">
                  <CardTitle>{item.label}</CardTitle>
                  <p className="abt-card-text">{item.text}</p>
                </div>
              </li>
            ))}
          </ul>

          {t('about.purpose.closing') && (
            <div className="abt-callout">
              <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-body">
                {t('about.purpose.closing')}
              </ScrollRevealText>
            </div>
          )}
        </div>
      </section>
    ),

    vision: (
      <section className="abt-section abt-section--white abt-section--divided">
        <div className="abt-container">
          <div className="abt-split-grid">
            <Head id="vision" />
            <div className="abt-split-body">
              <Paragraphs id="vision" />
            </div>
          </div>
        </div>
      </section>
    ),

    mission: (
      <section className="abt-section abt-section--tint abt-section--divided">
        <div className="abt-container">
          <div className="abt-split-grid">
            <Head id="mission">
              <ScrollRevealText as="p" variant="unblur-grow" tone="slate" className="abt-mission-intro">
                {t('about.mission.text')}
              </ScrollRevealText>
            </Head>

            <div className="abt-split-body">
              <ul className="abt-mission-grid">
                {t.list('about.mission.list').map((point, i) => (
                  <li key={i} className="abt-mission-card">
                    <div className="abt-mission-top">
                      <CheckCircle2 className="abt-mission-icon" aria-hidden="true" />
                      <span className="abt-index">{String(i + 1).padStart(2, '0')}</span>
                    </div>
                    <p className="abt-mission-text">{point.text}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>
    ),

    activities: (
      <section className="abt-section abt-section--white abt-section--divided">
        <div className="abt-container">
          <Head id="activities" />
          <div className="abt-cards-3">
            {t.list('about.activities.list').map((item, i) => (
              <div key={i} className="abt-feature-card">
                <div className="abt-feature-top">
                  {item.icon ? (
                    <div className="abt-feature-icon" aria-hidden="true">
                      <SiteIcon name={item.icon} size={19} />
                    </div>
                  ) : (
                    <span />
                  )}
                  <span className="abt-index">{String(i + 1).padStart(2, '0')}</span>
                </div>
                <CardTitle>{item.title}</CardTitle>
                <p className="abt-card-text">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    ),

    community: (
      <section className="abt-section abt-section--tint abt-section--divided">
        <div className="abt-container">
          <Head id="community" wide />
          <div className="abt-prose">
            <Paragraphs id="community" />
          </div>
          <div className="abt-cards-3">
            {t.list('about.community.list').map((branch, i) => (
              <div key={i} className="abt-branch-card">
                <span className="abt-branch-badge">{branch.code}</span>
                <CardTitle>{branch.title}</CardTitle>
                <p className="abt-card-text">{branch.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    ),

    beyond: (
      <section className="abt-section abt-section--white abt-section--divided">
        <div className="abt-container">
          <div className="abt-split-grid">
            <Head id="beyond" />
            <div className="abt-split-body">
              <Paragraphs id="beyond" />
            </div>
          </div>
        </div>
      </section>
    ),

    motto: <AboutManifesto />,
  };

  return (
    <div className="abt-page">
      <PageSections page="about" parts={parts} />
    </div>
  );
}

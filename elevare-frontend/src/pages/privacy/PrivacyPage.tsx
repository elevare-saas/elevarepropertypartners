/* /privacy: the privacy policy (built from what the code actually does) and the photo credits the bundled photos'
   licences require. The server renders this page's title and description too (backend/src/routes/seo.ts).
   NOTE for the owner: this is a plain-English summary, not legal advice. Have it reviewed for Thailand's PDPA
   (and the GDPR for visitors from the EU / UK) before relying on it, and update it when the site's data use changes. */
import {useEffect, type ReactNode} from 'react';
import {ConsentBanner, ScrollTopButton, SiteFooter, SiteHeader, wrap} from '@/components/site/SiteChrome';
import {CONFIG, LISTINGS, listingsStatus} from '@/concierge/data';
import {CREDITS, type Photo} from '@/concierge/photos';
import {GA_ID} from '@/lib/analytics';
import {cx} from '@/lib/format';
import {applySeo} from '@/lib/seo';

const UPDATED = '5 December 2026';

const LICENCES: Record<string, string> = {
  'CC BY 2.0': 'https://creativecommons.org/licenses/by/2.0/',
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC BY-SA 3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
  'Public domain': 'https://creativecommons.org/publicdomain/mark/1.0/'
};

/* the bundled photos the published homes use; all of them if the homes couldn't be loaded */
function usedCredits(): Photo[] {
  if (listingsStatus !== 'ok') return CREDITS;
  const used = new Set(LISTINGS.flatMap(l => [l.photo, ...(l.photos ?? [])]));
  return CREDITS.filter(c => used.has(c.src));
}

const link = 'text-ink underline';
const H2 = ({id, children}: {id?: string; children: ReactNode}) => (
  <h2 id={id} className="text-[clamp(24px,3vw,32px)] mt-[18px] scroll-mt-[90px]">
    {children}
  </h2>
);
const List = ({children}: {children: ReactNode}) => <ul className="m-0 pl-[20px] grid gap-[6px]">{children}</ul>;

export default function PrivacyPage() {
  useEffect(() => {
    applySeo({
      title: 'Privacy policy and photo credits | Elevare Property Partners',
      description:
        'What Elevare Property Partners collects when you use this website, why, who else is involved, and how to ask us to delete it. Plus credits for the photos we use.',
      path: '/privacy'
    });
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);
  const credits = usedCredits();
  const mail = (
    <a href={'mailto:' + CONFIG.email} className={link}>
      {CONFIG.email}
    </a>
  );

  return (
    <>
      <SiteHeader />
      <main className={cx(wrap, 'py-[56px]')}>
        <div className="grid gap-[14px] max-w-[820px] text-[15px] leading-[1.65] text-muted">
          <p className="m-0 text-[12px] tracking-[.2em] uppercase text-faint font-semibold">Last updated {UPDATED}</p>
          <h1 className="text-[clamp(34px,5vw,52px)] text-ink">Privacy policy</h1>
          <p className="m-0">
            Elevare Property Partners ({CONFIG.location}) runs this website. This page explains, in plain words, what we
            collect when you use it, why, and what you can ask us to do with it. Questions or requests: {mail}.
          </p>

          <H2>What we collect</H2>
          <List>
            <li>
              <b className="text-ink">Your enquiry, when you send it.</b> When you press “WhatsApp” or “Copy” to send us
              a message about a home, we record the enquiry once: the home(s) you asked about, how you chose to contact
              us, the answers you gave on the site (for example rent or buy, area, budget, dates, must-haves), the
              message text, a reference code, your first name if you typed one, and your browser type. We don’t ask for
              your phone number or email here: you contact us yourself on WhatsApp.
            </li>
            <li>
              <b className="text-ink">Analytics, only if you accept.</b>{' '}
              {GA_ID
                ? 'If you click “Accept” on the cookie banner, we use Google Analytics to count visits and see which pages and homes are useful. It sets cookies, IP anonymisation is on, and we never send it your name or message. Until you accept, Google Analytics isn’t loaded at all. You can change your mind with “Cookie settings” at the bottom of any page.'
                : 'This site does not currently run Google Analytics. If we turn it on, it will only load after you accept it on the cookie banner, with IP anonymisation, and never with your name or message.'}
            </li>
            <li>
              <b className="text-ink">Your cookie choice.</b> Whether you accepted or declined analytics is kept in your
              browser’s local storage (not sent to us), so we don’t ask again on every page.
            </li>
            <li>
              <b className="text-ink">Abuse protection.</b> Your IP address is used to limit how many enquiries can be
              sent in a short time. It is kept only briefly for that check.
            </li>
            <li>
              <b className="text-ink">Staff sign-in.</b> Our staff dashboard uses a secure session cookie. It is only
              set for Elevare staff who sign in, never for visitors.
            </li>
          </List>

          <H2>Why we use it</H2>
          <List>
            <li>To answer your enquiry, follow up on it and arrange viewings (taking steps you asked for).</li>
            <li>To keep the site working and protect it from spam and abuse (our legitimate interest).</li>
            <li>To understand how the site is used and improve it: only with your consent (analytics).</li>
          </List>
          <p className="m-0">We don’t sell your information, and we don’t use it for advertising.</p>

          <H2>Who else is involved</H2>
          <List>
            <li>
              <b className="text-ink">WhatsApp (Meta)</b>, when you choose to message us there: their own privacy policy
              applies to what you send on WhatsApp.
            </li>
            <li>
              <b className="text-ink">Google Analytics</b> (Google), only after you accept analytics cookies.
            </li>
            <li>
              <b className="text-ink">Google Fonts</b> (Google): the site’s typefaces load from Google’s servers, which
              see your IP address as part of that request.
            </li>
            <li>
              <b className="text-ink">Vercel</b>, which hosts the website and its server.
            </li>
            <li>
              <b className="text-ink">Supabase</b>, which hosts our database, where enquiries are stored.
            </li>
            <li>
              Our own email and business tools, if we forward an enquiry to our team (for example by email) so an
              advisor can reply.
            </li>
          </List>
          <p className="m-0">
            Some of these companies process data outside Thailand. We only share what they need to provide their
            service.
          </p>

          <H2>How long we keep it</H2>
          <p className="m-0">
            We keep enquiries for as long as we need them to follow up with you and run the business (for example while
            you are looking for, renting or buying a home with us). You can ask us to delete yours at any time.
            Analytics data is kept by Google under the retention set in our Google Analytics account.
          </p>

          <H2>Your rights</H2>
          <p className="m-0">
            You can ask us what we hold about you, ask us to correct or delete it, or withdraw your consent to analytics
            (use “Cookie settings”, or clear this site’s data in your browser). Email {mail}: we reply as soon as we
            can, and within 30 days. You can also complain to Thailand’s Personal Data Protection Committee.
          </p>

          <H2 id="credits">Photo credits</H2>
          {credits.length ? (
            <>
              <p className="m-0">
                Some photos on this site come from Wikimedia Commons and are used under the licences below. Photos were
                resized and converted to WebP.
              </p>
              <ul className="m-0 pl-[20px] grid gap-[8px] text-[14px]">
                {credits.map(c => (
                  <li key={c.src}>
                    <span className="text-ink">{c.caption}</span>: “{c.title}” by {c.author},{' '}
                    {LICENCES[c.license] ? (
                      <a href={LICENCES[c.license]} target="_blank" rel="noopener license" className={link}>
                        {c.license}
                      </a>
                    ) : (
                      c.license
                    )}
                    , via{' '}
                    <a href={c.page} target="_blank" rel="noopener" className={link}>
                      Wikimedia Commons
                    </a>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="m-0">All photos currently on this site are our own or supplied by the property owners.</p>
          )}
        </div>
      </main>
      <SiteFooter />
      <ScrollTopButton />
      <ConsentBanner />
    </>
  );
}

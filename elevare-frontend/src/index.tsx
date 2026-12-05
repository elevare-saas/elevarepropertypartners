/* pages load on demand, so the public site never downloads admin code.
   Website settings (areas, market estimates, contact details) come from the database before anything renders.
   The loading screen in index.html stays until the page is ready (lib/boot.ts). */
import ReactDOM from 'react-dom/client';
import {initAnalytics} from './lib/analytics';
import {finishBoot} from './lib/boot';
import {idFromPath} from './lib/seo';
import {loadSettings} from './lib/siteSettings';
import {loadListings as loadListingsOnly} from './pages/home/loadListings';
import {adminPathFor} from './routes/paths';
import './index.css';

/* listings and settings load side by side */
const loadListings = () => Promise.all([loadListingsOnly(), loadSettings()]);

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);
/* show a page, then close the loading screen (public pages: once the photos on the first screen are in) */
const show = (page: React.ReactNode, waitForPhotos = false) => {
  root.render(page);
  finishBoot({waitForPhotos});
};

const url = location.hash.startsWith('#/') ? new URL(location.hash.slice(1), location.origin) : new URL(location.href);
const adminPath = adminPathFor(url.pathname);
const path = location.pathname.replace(/\/+$/, '') || '/';
const listingId = idFromPath(path);

if (adminPath) {
  if (adminPath + url.search !== location.pathname + location.search || location.hash)
    history.replaceState(null, '', adminPath + url.search);
  Promise.all([import('./routes/AdminRoutes'), loadSettings()]).then(([{default: AdminRoutes}]) =>
    show(<AdminRoutes />)
  );
} else {
  initAnalytics();
  if (path === '/properties' || path === '/properties/for-rent' || path === '/properties/for-sale')
    history.replaceState(null, '', '/' + location.hash);
  if (location.pathname === '/') {
    loadListings()
      .then(() => import('./pages/home/HomePage'))
      .then(({default: HomePage}) => show(<HomePage />, true));
  } else if (listingId) {
    loadListings().then(async () => {
      const {fetchAndOpenListing} = await import('./concierge/actions');
      const result = await fetchAndOpenListing(listingId);
      if (result === 'gone') {
        const {default: NotFoundPage} = await import('./pages/not-found/NotFoundPage');
        return show(<NotFoundPage property />);
      }
      if (result === 'offline') history.replaceState(null, '', '/');
      const {default: HomePage} = await import('./pages/home/HomePage');
      show(<HomePage />, true);
      if (result === 'offline') alert('We couldn’t load this home just now. Please try again in a moment.');
    });
  } else if (path === '/privacy') {
    /* the listings tell the photo credits which bundled photos are in use */
    Promise.all([import('./pages/privacy/PrivacyPage'), loadListings()]).then(([{default: PrivacyPage}]) =>
      show(<PrivacyPage />)
    );
  } else {
    Promise.all([import('./pages/not-found/NotFoundPage'), loadSettings()]).then(([{default: NotFoundPage}]) =>
      show(<NotFoundPage />)
    );
  }
}

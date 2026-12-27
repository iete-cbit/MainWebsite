import React, { useState, useEffect, lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import CartDrawer from './components/CartDrawer';
import ChatTab from './components/ChatTab';
import RazorpayModal from './components/RazorpayModal';
import IntroScreen from './components/IntroScreen';
import ScrollRevealFilters from './components/ScrollRevealFilters';
import SiteHead from './components/SiteHead';
import SiteNotice from './components/SiteNotice';
import HiddenPage from './components/HiddenPage';
import { SiteDataProvider, useSiteData } from './context/SiteDataContext';
import { eventById, isPageHidden, pageForPath } from './utils/siteLayout';

import HomePage from './pages/HomePage';
import AboutPage from './pages/AboutPage';
import MembershipPage from './pages/MembershipPage';
import ProjectsPage from './pages/ProjectsPage';
import WingDetailPage from './pages/WingDetailPage';
import ProjectPitchPage from './pages/ProjectPitchPage';
import EventsPage from './pages/EventsPage';
import EventDivisionPage from './pages/EventDivisionPage';
import FestRegistrationsPage from './pages/FestRegistrationsPage';
import VaultPage from './pages/VaultPage';
import ChatStudentPage from './pages/ChatStudentPage';
import NextStepsPage from './pages/NextStepsPage';
import GalleryPage from './pages/GalleryPage';
import AlbumPage from './pages/AlbumPage';
import CustomPage from './pages/CustomPage';

const AdminPage = lazy(() => import('./pages/AdminPage'));
const MemberPortalPage = lazy(() => import('./pages/MemberPortalPage'));
const ChatsPage = lazy(() => import('./pages/ChatsPage'));
const InterviewPage = lazy(() => import('./pages/InterviewPage'));
const MeetingsPage = lazy(() => import('./pages/MeetingsPage'));
const RecruitmentPage = lazy(() => import('./pages/RecruitmentPage'));
const FeedbackPage = lazy(() => import('./pages/FeedbackPage'));
const MyDetailsPage = lazy(() => import('./pages/MyDetailsPage'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
}

/** /e/<event>: the address in QR codes. Goes to the page the event is on now. */
function EventLink() {
  const { siteData, contentLoaded } = useSiteData();
  const { eventId } = useParams();
  const found = eventById(siteData, eventId);
  if (!found && !contentLoaded) return <div className="py-24 text-center text-sm text-slate-500">Loading the event...</div>;
  return <Navigate to={found?.path || '/events'} replace />;
}

/** Checks whether the page at this address was hidden in Admin → Pages. */
function PageGate({ children }) {
  const { siteData } = useSiteData();
  const { pathname } = useLocation();
  const page = pageForPath(pathname);
  return <HiddenPage hidden={Boolean(page && isPageHidden(siteData, page.id))}>{children}</HiddenPage>;
}

export default function App() {
  const { pathname } = useLocation();
  const isAdminRoute = pathname.startsWith('/admin');
  const isChats = /^\/chats(\/|$)/.test(pathname); // fills the screen like an app
  const isInterview = /^\/(interview|team-head|meetings)(\/|$)/.test(pathname); // only the interviews or meetings, without menu and footer
  // Logo screen: only when the website is opened (or refreshed) on the home page
  const [openedOnHome] = useState(pathname === '/');
  const [cartOpen, setCartOpen] = useState(false);
  const [razorpaySession, setRazorpaySession] = useState(null);
  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem('cbit_iete_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem('cbit_iete_cart', JSON.stringify(cart));
  }, [cart]);

  const handleAddToCart = (product, size, color) => {
    setCart((prev) => {
      const idx = prev.findIndex(
        (i) => i.id === product.id && i.size === size && i.color === color
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], qty: copy[idx].qty + 1 };
        return copy;
      }
      return [
        ...prev,
        {
          id: product.id,
          title: product.title,
          price: product.price,
          image: product.image,
          size,
          color,
          qty: 1,
        },
      ];
    });
  };

  const handleUpdateQty = (target, delta) => {
    setCart((prev) =>
      prev
        .map((i) =>
          i.id === target.id && i.size === target.size && i.color === target.color
            ? { ...i, qty: i.qty + delta }
            : i
        )
        .filter((i) => i.qty > 0)
    );
  };

  const handleRemoveItem = (target) => {
    setCart((prev) =>
      prev.filter(
        (i) => !(i.id === target.id && i.size === target.size && i.color === target.color)
      )
    );
  };

  const cartCount = cart.reduce((sum, i) => sum + i.qty, 0);

  return (
    <SiteDataProvider>
      <div className={`${isChats ? 'cht-app' : isInterview ? 'ivr-app' : 'min-h-screen'} flex flex-col bg-white text-iete-950`}>
        <ScrollToTop />
        <SiteHead />
        {!isAdminRoute && <ScrollRevealFilters />}
        {openedOnHome && <IntroScreen />}
        {!isAdminRoute && !isInterview && <Navbar />}

        <main className="flex-1">
          <PageGate>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route
                path="/membership"
                element={<MembershipPage onOpenSimulator={setRazorpaySession} />}
              />
              <Route path="/projects" element={<ProjectsPage />} />
              <Route path="/projects/pitch" element={<ProjectPitchPage />} />
              <Route path="/projects/:wingSlug/pitch" element={<ProjectPitchPage />} />
              <Route path="/projects/:wingSlug" element={<WingDetailPage />} />
              <Route path="/events" element={<EventsPage />} />
              <Route path="/e/:eventId" element={<EventLink />} />
              <Route
                path="/events/:divisionSlug"
                element={<EventDivisionPage onOpenSimulator={setRazorpaySession} />}
              />
              <Route
                path="/fest-registrations"
                element={<FestRegistrationsPage onOpenSimulator={setRazorpaySession} />}
              />
              {[['/vault', 'merch'], ['/vault/ids', 'ids']].map(([routePath, section]) => (
                <Route
                  key={routePath}
                  path={routePath}
                  element={
                    <VaultPage
                      key={section}
                      section={section}
                      cartCount={cartCount}
                      onAddToCart={handleAddToCart}
                      onOpenCart={() => setCartOpen(true)}
                    />
                  }
                />
              ))}
              <Route path="/merch" element={<Navigate to="/vault" replace />} />
              <Route path="/chat-with-a-student" element={<ChatStudentPage />} />
              {['/chats', '/chats/:chatId'].map((routePath) => (
                <Route
                  key={routePath}
                  path={routePath}
                  element={
                    <Suspense fallback={<div className="py-24 text-center text-sm text-slate-500">Loading your chats...</div>}>
                      <ChatsPage />
                    </Suspense>
                  }
                />
              ))}
              {['/team-head', '/interview', '/interview/:id'].map((routePath) => (
                <Route
                  key={routePath}
                  path={routePath}
                  element={
                    <Suspense fallback={<div className="py-24 text-center text-sm text-slate-500">Loading the interviews...</div>}>
                      <InterviewPage />
                    </Suspense>
                  }
                />
              ))}
              {['/meetings', '/meetings/:id'].map((routePath) => (
                <Route
                  key={routePath}
                  path={routePath}
                  element={
                    <Suspense fallback={<div className="py-24 text-center text-sm text-slate-500">Loading the meetings...</div>}>
                      <MeetingsPage />
                    </Suspense>
                  }
                />
              ))}
              <Route path="/gallery" element={<GalleryPage />} />
              <Route path="/gallery/:albumSlug" element={<AlbumPage />} />
              <Route path="/next-steps" element={<NextStepsPage />} />
              <Route
                path="/eb-recruitment"
                element={
                  <Suspense fallback={<div className="py-24 text-center text-sm text-slate-500">Loading the form...</div>}>
                    <RecruitmentPage />
                  </Suspense>
                }
              />
              <Route
                path="/feedback/:eventId"
                element={
                  <Suspense fallback={<div className="py-24 text-center text-sm text-slate-500">Loading the form...</div>}>
                    <FeedbackPage />
                  </Suspense>
                }
              />
              <Route
                path="/my-details"
                element={
                  <Suspense fallback={<div className="py-24 text-center text-sm text-slate-500">Loading your details...</div>}>
                    <MyDetailsPage />
                  </Suspense>
                }
              />
              {['/login', '/portal', '/student-login', '/member-login', '/my-membership'].map((routePath) => (
                <Route
                  key={routePath}
                  path={routePath}
                  element={
                    <Suspense
                      fallback={
                        <div className="py-24 text-center text-sm text-slate-500">
                          Loading Student Portal...
                        </div>
                      }
                    >
                      <MemberPortalPage cartCount={cartCount} onOpenCart={() => setCartOpen(true)} />
                    </Suspense>
                  }
                />
              ))}
              <Route
                path="/admin"
                element={
                  <Suspense
                    fallback={
                      <div className="py-24 text-center text-sm text-slate-500">
                        Loading Admin Console...
                      </div>
                    }
                  >
                    <AdminPage />
                  </Suspense>
                }
              />
              <Route
                path="*"
                element={
                  <CustomPage>
                    <HomePage />
                  </CustomPage>
                }
              />
            </Routes>
          </PageGate>
        </main>

        {!isAdminRoute && !isChats && !isInterview && <Footer />}
        {!isAdminRoute && !isChats && !isInterview && <SiteNotice />}

        {!isAdminRoute && !isChats && !isInterview && <ChatTab />}

        {!isAdminRoute && (
          <CartDrawer
            open={cartOpen}
            onClose={() => setCartOpen(false)}
            cart={cart}
            onUpdateQty={handleUpdateQty}
            onRemove={handleRemoveItem}
            onClearCart={() => setCart([])}
            onOpenSimulator={setRazorpaySession}
          />
        )}

        <RazorpayModal
          session={razorpaySession}
          onClose={() => setRazorpaySession(null)}
        />
      </div>
    </SiteDataProvider>
  );
}

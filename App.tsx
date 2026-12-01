import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { Specialties } from './components/Specialties';
import { About } from './components/About';
import { Team } from './components/Team';
import { Features } from './components/Features';
import { Reviews } from './components/Reviews';
import { Contact } from './components/Contact';
import { Footer } from './components/Footer';
import { SecretAuthModal } from './components/SecretAuthModal';
import { DeveloperPanel } from './components/DeveloperPanel';
import { DEFAULT_SITE_CONFIG, SiteConfig } from './types';
import { MessageCircle } from 'lucide-react';

const App: React.FC = () => {
  const [scrolled, setScrolled] = useState(false);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [devPanelOpen, setDevPanelOpen] = useState(false);
  const [devToken, setDevToken] = useState<string | null>(null);
  const [envManagedAuth, setEnvManagedAuth] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 50);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/site-config')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('API unavailable'))))
      .catch(() => fetch('/site-config.json').then((res) => (res.ok ? res.json() : null)))
      .then((data: SiteConfig | null) => {
        if (active && data && data.images && Array.isArray(data.team) && Array.isArray(data.hours)) {
          setSiteConfig(data);
        }
      })
      .catch(() => {
        // Fallback to default config if offline
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const faviconUrl = siteConfig.images.faviconUrl?.trim();
    const existingLinks = document.querySelectorAll('link[data-biodonto-favicon="true"]');
    existingLinks.forEach((el) => el.remove());

    if (!faviconUrl) return;

    const iconLink = document.createElement('link');
    iconLink.rel = 'icon';
    iconLink.href = faviconUrl;
    iconLink.setAttribute('data-biodonto-favicon', 'true');
    document.head.appendChild(iconLink);

    const appleLink = document.createElement('link');
    appleLink.rel = 'apple-touch-icon';
    appleLink.href = faviconUrl;
    appleLink.setAttribute('data-biodonto-favicon', 'true');
    document.head.appendChild(appleLink);
  }, [siteConfig.images.faviconUrl]);

  const handleSecretTrigger = () => {
    if (devToken) {
      setDevPanelOpen(true);
    } else {
      setAuthModalOpen(true);
    }
  };

  const handleAuthenticated = (token: string, envManaged: boolean) => {
    setDevToken(token);
    setEnvManagedAuth(envManaged);
    setAuthModalOpen(false);
    setDevPanelOpen(true);
  };

  const handleLogout = () => {
    setDevToken(null);
    setDevPanelOpen(false);
  };

  return (
    <div className="relative min-h-screen">
      <Header scrolled={scrolled} logoUrl={siteConfig.images.logoUrl} />
      
      <main>
        <Hero backgroundImage={siteConfig.images.heroBackground} />
        <Specialties />
        <About aboutImage={siteConfig.images.aboutImage} />
        <Features />
        <Team team={siteConfig.team} />
        <Reviews />
        <Contact hours={siteConfig.hours} />
      </main>

      <Footer onSecretTrigger={handleSecretTrigger} logoUrl={siteConfig.images.logoUrl} />

      <SecretAuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />

      {devToken && (
        <DeveloperPanel
          isOpen={devPanelOpen}
          token={devToken}
          envManaged={envManagedAuth}
          config={siteConfig}
          onClose={() => setDevPanelOpen(false)}
          onLogout={handleLogout}
          onConfigSaved={(updated) => setSiteConfig(updated)}
        />
      )}

      {/* Floating WhatsApp Button */}
      <a
        href="https://api.whatsapp.com/send?phone=551139036333"
        target="_blank"
        rel="noopener noreferrer"
        className="fixed bottom-6 right-6 z-50 bg-green-500 text-white p-4 rounded-full shadow-2xl hover:bg-green-600 transition-all transform hover:scale-110 flex items-center justify-center"
        aria-label="Agendar via WhatsApp"
      >
        <MessageCircle size={28} />
      </a>
    </div>
  );
};

export default App;
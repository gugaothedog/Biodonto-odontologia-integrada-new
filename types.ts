export interface TeamMember {
  id: string;
  name: string;
  role: string;
}

export interface BusinessHour {
  id: string;
  day: string;
  time: string;
  closed: boolean;
}

export interface SiteImages {
  logoUrl: string;
  faviconUrl: string;
  heroBackground: string;
  aboutImage: string;
}

export interface SiteConfig {
  images: SiteImages;
  team: TeamMember[];
  hours: BusinessHour[];
}

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  images: {
    logoUrl: '',
    faviconUrl: '',
    heroBackground:
      'https://images.unsplash.com/photo-1629909613654-28e377c37b09?auto=format&fit=crop&q=80&w=2000',
    aboutImage:
      'https://images.unsplash.com/photo-1606811841689-23dfddce3e95?auto=format&fit=crop&q=80&w=800',
  },
  team: [
    { id: '1', name: 'Dra. Mily', role: 'Biomedicina & Estética' },
    { id: '2', name: 'Dr. Anderson', role: 'Implantodontia' },
    { id: '3', name: 'Dr. Ramon', role: 'Implantodontista' },
    { id: '4', name: 'Chaiane', role: 'Assistente Odontológica' },
    { id: '5', name: 'Luiz Gustavo', role: 'T.I' },
  ],
  hours: [
    { id: 'h1', day: 'Segunda a Sexta', time: '09h às 17h', closed: false },
    { id: 'h2', day: 'Sábado', time: '09h às 13h', closed: false },
    { id: 'h3', day: 'Domingo', time: 'Fechado', closed: true },
  ],
};

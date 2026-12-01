import React from 'react';

interface FooterProps {
  onSecretTrigger: () => void;
  logoUrl?: string;
}

export const Footer: React.FC<FooterProps> = ({ onSecretTrigger, logoUrl }) => {
  return (
    <footer className="bg-gray-900 text-gray-400 py-16 border-t border-gray-800">
      <div className="container mx-auto px-4">
        <div className="flex flex-col md:flex-row justify-between items-center gap-12">
          {/* Footer Branding with Tagline Below */}
          <div className="flex flex-col items-center md:items-start">
            <div className="flex items-center gap-3.5 mb-4">
              {logoUrl && (
                <div className="w-11 h-11 rounded-full overflow-hidden flex-shrink-0 shadow-md">
                  <img
                    src={logoUrl}
                    alt="Logo Biodonto"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="flex flex-col items-center md:items-start leading-none">
                <h2 className="text-2xl font-bold text-white tracking-tight">Biodonto</h2>
                <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-blue-500 mt-1">Odontologia Integrada</span>
              </div>
            </div>
            <a
              href="#localizacao"
              className="text-sm max-w-xs text-center md:text-left leading-relaxed hover:text-gray-200 transition-colors"
            >
              Estr. Turística do Jaraguá, 1055 - sala 9 <br />
              Vila Jaraguá, São Paulo - SP
            </a>
          </div>

          <div className="text-sm text-center md:text-right">
            <p className="font-bold text-white mb-1">Biodonto</p>
            <p>&copy; {new Date().getFullYear()} Todos os direitos reservados.</p>
          </div>
        </div>
        
        <div className="mt-12 pt-8 border-t border-gray-800 text-center text-xs opacity-40">
          Cuidando do sorriso de adultos e crianças com tecnologia e humanização. <br />
          Atendimento humanizado e{' '}
          <button
            type="button"
            onClick={onSecretTrigger}
            onContextMenu={(event) => {
              event.preventDefault();
              onSecretTrigger();
            }}
            className="bg-transparent border-0 p-0 m-0 font-inherit text-inherit cursor-default select-none focus:outline-none"
            tabIndex={-1}
            aria-hidden="true"
          >
            protocolos rigorosos.
          </button>
        </div>
      </div>
    </footer>
  );
};
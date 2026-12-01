import React, { useState, useEffect, useRef } from 'react';

interface SecretAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, envManaged: boolean) => void;
}

export const SecretAuthModal: React.FC<SecretAuthModalProps> = ({
  isOpen,
  onClose,
  onAuthenticated,
}) => {
  const [password, setPassword] = useState('');
  const [setupKey, setSetupKey] = useState('');
  const [configured, setConfigured] = useState<boolean>(true);
  const [envManaged, setEnvManaged] = useState<boolean>(false);
  const [loading, setLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setPassword('');
      setSetupKey('');
      setHasError(false);
      return;
    }

    let cancelled = false;
    fetch('/api/dev/status')
      .then((res) => (res.ok ? res.json() : { configured: true, envManaged: false }))
      .then((data: { configured?: boolean; envManaged?: boolean }) => {
        if (!cancelled) {
          setConfigured(Boolean(data.configured));
          setEnvManaged(Boolean(data.envManaged));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setConfigured(true);
        }
      });

    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 30);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || loading) return;

    setLoading(true);
    setHasError(false);

    try {
      const endpoint = configured ? '/api/dev/login' : '/api/dev/claim';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, setupKey }),
      });

      if (!res.ok) {
        setHasError(true);
        setPassword('');
        inputRef.current?.focus();
        return;
      }

      const data = (await res.json()) as { token?: string };
      if (data.token) {
        setPassword('');
        onAuthenticated(data.token, envManaged);
      } else {
        setHasError(true);
      }
    } catch {
      setHasError(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xs"
      >
        {!configured && (
          <input
            type="password"
            value={setupKey}
            onChange={(e) => {
              setSetupKey(e.target.value);
              if (hasError) setHasError(false);
            }}
            placeholder="Código único de primeiro acesso"
            autoComplete="off"
            disabled={loading || checkingStatus || Boolean(statusError)}
            className="w-full mb-3 px-4 py-3 rounded-xl bg-white text-gray-900 placeholder-gray-400 shadow-2xl outline-none border-2 border-transparent focus:border-[#64B5F6]"
          />
        )}
        <input
          ref={inputRef}
          type="password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (hasError) setHasError(false);
          }}
          placeholder={checkingStatus ? 'Verificando...' : configured ? 'Senha' : 'Escolha sua nova senha'}
          autoComplete={configured ? 'current-password' : 'new-password'}
          minLength={configured ? 1 : 8}
          maxLength={128}
          disabled={loading || checkingStatus || Boolean(statusError)}
          className={`w-full px-4 py-3 rounded-xl bg-white text-gray-900 placeholder-gray-400 shadow-2xl outline-none border-2 transition-all ${
            hasError
              ? 'border-red-500 ring-2 ring-red-500/30'
              : 'border-transparent focus:border-[#64B5F6]'
          }`}
        />
      </form>
    </div>
  );
};

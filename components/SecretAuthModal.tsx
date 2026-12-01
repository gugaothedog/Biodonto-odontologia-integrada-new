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
  const [configured, setConfigured] = useState<boolean>(true);
  const [envManaged, setEnvManaged] = useState<boolean>(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [statusError, setStatusError] = useState('');
  const [checkingStatus, setCheckingStatus] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setPassword('');
      setErrorMessage('');
      setStatusError('');
      setCheckingStatus(false);
      return;
    }

    let cancelled = false;
    setCheckingStatus(true);
    setStatusError('');
    fetch('/api/dev/status')
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          configured?: boolean;
          envManaged?: boolean;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || `Falha ao verificar o painel (erro ${res.status}).`);
        }
        if (!cancelled) {
          setConfigured(Boolean(data.configured));
          setEnvManaged(Boolean(data.envManaged));
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setStatusError(error instanceof Error ? error.message : 'Não foi possível verificar a configuração do painel.');
        }
      })
      .finally(() => {
        if (!cancelled) setCheckingStatus(false);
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
    if (!password || loading || checkingStatus || statusError) return;

    setLoading(true);
    setErrorMessage('');

    try {
      const endpoint = configured ? '/api/dev/login' : '/api/dev/claim';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        error?: string;
      };

      if (!res.ok) {
        setErrorMessage(data.error || `Não foi possível entrar (erro ${res.status}).`);
        setPassword('');
        inputRef.current?.focus();
        return;
      }

      if (data.token) {
        setPassword('');
        onAuthenticated(data.token, envManaged);
      } else {
        setErrorMessage(data.error || 'O servidor não retornou uma sessão válida.');
      }
    } catch {
      setErrorMessage('Não foi possível conectar ao servidor. Verifique a implantação e tente novamente.');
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
        {statusError && (
          <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {statusError}
          </p>
        )}
        {!configured && !statusError && (
          <p className="mb-2 text-center text-sm font-semibold text-white">
            Escolha sua senha para ativar o painel
          </p>
        )}
        <input
          ref={inputRef}
          type="password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (errorMessage) setErrorMessage('');
          }}
          placeholder={checkingStatus ? 'Verificando...' : configured ? 'Senha' : 'Escolha sua senha'}
          autoComplete={configured ? 'current-password' : 'new-password'}
          minLength={configured ? 1 : 8}
          maxLength={128}
          disabled={loading || checkingStatus || Boolean(statusError)}
          aria-invalid={Boolean(errorMessage)}
          aria-describedby={errorMessage ? 'dev-login-error' : undefined}
          className={`w-full px-4 py-3 rounded-xl bg-white text-gray-900 placeholder-gray-400 shadow-2xl outline-none border-2 transition-all ${
            errorMessage
              ? 'border-red-500 ring-2 ring-red-500/30'
              : 'border-transparent focus:border-[#64B5F6]'
          }`}
        />
        {errorMessage && (
          <p
            id="dev-login-error"
            role="alert"
            aria-live="polite"
            className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {errorMessage}
          </p>
        )}
        {loading && (
          <p className="mt-2 text-center text-sm text-white" role="status">
            Verificando...
          </p>
        )}
        <button type="submit" disabled={loading || checkingStatus || Boolean(statusError) || !password} className="sr-only">
          Entrar
        </button>
      </form>
    </div>
  );
};

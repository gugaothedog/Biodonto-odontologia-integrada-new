import React, { useState, useEffect } from 'react';
import {
  X,
  Image as ImageIcon,
  Users,
  Clock,
  Plus,
  Trash2,
  Upload,
  RotateCcw,
  Save,
  LogOut,
  KeyRound,
  Check,
} from 'lucide-react';
import { SiteConfig, DEFAULT_SITE_CONFIG, TeamMember, BusinessHour } from '../types';

interface DeveloperPanelProps {
  isOpen: boolean;
  token: string;
  envManaged: boolean;
  config: SiteConfig;
  onClose: () => void;
  onLogout: () => void;
  onConfigSaved: (updated: SiteConfig) => void;
}

type TabKey = 'images' | 'team' | 'hours' | 'security';

export const DeveloperPanel: React.FC<DeveloperPanelProps> = ({
  isOpen,
  token,
  envManaged,
  config,
  onClose,
  onLogout,
  onConfigSaved,
}) => {
  const [activeTab, setActiveTab] = useState<TabKey>('images');
  const [draft, setDraft] = useState<SiteConfig>(config);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberRole, setNewMemberRole] = useState('');
  const [newHourDay, setNewHourDay] = useState('');
  const [newHourTime, setNewHourTime] = useState('');
  const [newHourClosed, setNewHourClosed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<'logoUrl' | 'faviconUrl' | 'heroBackground' | 'aboutImage' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraft(JSON.parse(JSON.stringify(config)) as SiteConfig);
      setFeedback(null);
    }
  }, [isOpen, config]);

  if (!isOpen) return null;

  const showMessage = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/site-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(draft),
      });

      if (res.status === 401) {
        onLogout();
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        showMessage('error', data.error || 'Não foi possível salvar as alterações.');
        return;
      }

      onConfigSaved(data as SiteConfig);
      showMessage('success', 'Alterações salvas e aplicadas no site!');
    } catch {
      showMessage('error', 'Erro de conexão ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  const handleImageUpload = async (
    field: 'logoUrl' | 'faviconUrl' | 'heroBackground' | 'aboutImage',
    file: File | undefined
  ) => {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      showMessage('error', 'A imagem deve ter no máximo 3MB neste envio.');
      return;
    }

    setUploadingField(field);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/dev/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type,
          dataBase64,
        }),
      });

      if (res.status === 401) {
        onLogout();
        return;
      }

      const data = await res.json();
      if (!res.ok || !data.url) {
        showMessage('error', data.error || 'Erro ao enviar imagem.');
        return;
      }

      setDraft((prev) => ({
        ...prev,
        images: {
          ...prev.images,
          [field]: data.url,
        },
      }));
      showMessage('success', 'Imagem enviada! Clique em Salvar para publicar.');
    } catch {
      showMessage('error', 'Falha no upload da imagem.');
    } finally {
      setUploadingField(null);
    }
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newMemberName.trim();
    const role = newMemberRole.trim();
    if (!name || !role) return;

    const newItem: TeamMember = {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      name,
      role,
    };
    setDraft((prev) => ({ ...prev, team: [...prev.team, newItem] }));
    setNewMemberName('');
    setNewMemberRole('');
  };

  const handleUpdateMember = (id: string, field: 'name' | 'role', value: string) => {
    setDraft((prev) => ({
      ...prev,
      team: prev.team.map((m) => (m.id === id ? { ...m, [field]: value } : m)),
    }));
  };

  const handleRemoveMember = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      team: prev.team.filter((m) => m.id !== id),
    }));
  };

  const handleAddHour = (e: React.FormEvent) => {
    e.preventDefault();
    const day = newHourDay.trim();
    const time = (newHourClosed && !newHourTime.trim() ? 'Fechado' : newHourTime).trim();
    if (!day || !time) return;

    const newItem: BusinessHour = {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      day,
      time,
      closed: newHourClosed,
    };
    setDraft((prev) => ({ ...prev, hours: [...prev.hours, newItem] }));
    setNewHourDay('');
    setNewHourTime('');
    setNewHourClosed(false);
  };

  const handleUpdateHour = (
    id: string,
    field: 'day' | 'time' | 'closed',
    value: string | boolean
  ) => {
    setDraft((prev) => ({
      ...prev,
      hours: prev.hours.map((h) => (h.id === id ? { ...h, [field]: value } : h)),
    }));
  };

  const handleRemoveHour = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      hours: prev.hours.filter((h) => h.id !== id),
    }));
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || !newPassword) return;
    setChangingPassword(true);
    try {
      const res = await fetch('/api/dev/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      const data = await res.json();
      if (!res.ok) {
        showMessage('error', data.error || 'Erro ao alterar senha.');
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      showMessage('success', 'Senha alterada com sucesso!');
    } catch {
      showMessage('error', 'Erro ao alterar senha.');
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-4xl max-h-[90vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-gray-200">
        {/* Header */}
        <div className="bg-[#0D47A1] text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Painel do Desenvolvedor</h2>
            <p className="text-xs text-blue-200">Edite imagens, colaboradores e horários de funcionamento</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold transition-colors"
              title="Sair do modo desenvolvedor"
            >
              <LogOut size={14} />
              Sair
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg hover:bg-white/15 transition-colors"
              aria-label="Fechar painel"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-gray-200 bg-gray-50 px-6 gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('images')}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'images'
                ? 'border-[#0D47A1] text-[#0D47A1]'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <ImageIcon size={16} />
            Imagens & Logo
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('team')}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'team'
                ? 'border-[#0D47A1] text-[#0D47A1]'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <Users size={16} />
            Colaboradores ({draft.team.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('hours')}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'hours'
                ? 'border-[#0D47A1] text-[#0D47A1]'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <Clock size={16} />
            Horários ({draft.hours.length})
          </button>
          {!envManaged && (
            <button
              type="button"
              onClick={() => setActiveTab('security')}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                activeTab === 'security'
                  ? 'border-[#0D47A1] text-[#0D47A1]'
                  : 'border-transparent text-gray-500 hover:text-gray-800'
              }`}
            >
              <KeyRound size={16} />
              Senha
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {feedback && (
            <div
              className={`px-4 py-3 rounded-xl text-sm font-medium flex items-center gap-2 ${
                feedback.type === 'success'
                  ? 'bg-green-50 text-green-800 border border-green-200'
                  : 'bg-red-50 text-red-800 border border-red-200'
              }`}
            >
              {feedback.type === 'success' && <Check size={16} />}
              {feedback.text}
            </div>
          )}

          {activeTab === 'images' && (
            <div className="space-y-6">
              {/* Circular Logo */}
              <div className="bg-blue-50/60 p-5 rounded-2xl border border-blue-100 flex flex-col sm:flex-row items-center gap-6">
                <div className="w-24 h-24 rounded-full overflow-hidden flex-shrink-0 bg-white border-2 border-dashed border-blue-200 flex items-center justify-center shadow-sm">
                  {draft.images.logoUrl ? (
                    <img
                      src={draft.images.logoUrl}
                      alt="Prévia da logo"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[11px] font-semibold text-gray-400 text-center px-2">
                      Invisível
                    </span>
                  )}
                </div>

                <div className="flex-1 w-full space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-gray-900">Logo Circular (Cabeçalho)</h3>
                      <p className="text-xs text-gray-500">
                        Aparece em formato redondo antes de &quot;Biodonto&quot;. Vazio = invisível.
                      </p>
                    </div>
                    {draft.images.logoUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            images: { ...prev.images, logoUrl: '' },
                          }))
                        }
                        className="text-xs text-red-600 hover:text-red-700 font-semibold flex items-center gap-1 whitespace-nowrap"
                      >
                        <RotateCcw size={12} />
                        Deixar invisível
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={draft.images.logoUrl}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          images: { ...prev.images, logoUrl: e.target.value },
                        }))
                      }
                      placeholder="Cole a URL da logo ou envie abaixo (vazio = invisível)"
                      className="flex-1 px-3 py-2 rounded-xl border border-gray-300 text-sm focus:border-[#0D47A1] outline-none bg-white"
                    />
                    <label className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#0D47A1] hover:bg-blue-800 text-sm font-semibold text-white cursor-pointer transition-colors whitespace-nowrap">
                      <Upload size={16} />
                      {uploadingField === 'logoUrl' ? 'Enviando...' : 'Enviar logo'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          handleImageUpload('logoUrl', file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Site Favicon */}
              <div className="bg-blue-50/40 p-5 rounded-2xl border border-blue-100 flex flex-col sm:flex-row items-center gap-6">
                <div className="w-16 h-16 rounded-2xl overflow-hidden flex-shrink-0 bg-white border-2 border-dashed border-blue-200 flex items-center justify-center shadow-sm">
                  {draft.images.faviconUrl ? (
                    <img
                      src={draft.images.faviconUrl}
                      alt="Prévia do favicon"
                      className="w-10 h-10 object-contain"
                    />
                  ) : (
                    <span className="text-[10px] font-semibold text-gray-400 text-center px-1">
                      Padrão
                    </span>
                  )}
                </div>

                <div className="flex-1 w-full space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-gray-900">Favicon do Site (Ícone da Aba)</h3>
                      <p className="text-xs text-gray-500">
                        Ícone exibido na aba do navegador. Aceita PNG, JPG, WEBP ou ICO.
                      </p>
                    </div>
                    {draft.images.faviconUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            images: { ...prev.images, faviconUrl: '' },
                          }))
                        }
                        className="text-xs text-red-600 hover:text-red-700 font-semibold flex items-center gap-1 whitespace-nowrap"
                      >
                        <RotateCcw size={12} />
                        Remover favicon
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={draft.images.faviconUrl}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          images: { ...prev.images, faviconUrl: e.target.value },
                        }))
                      }
                      placeholder="Cole a URL do favicon ou envie abaixo"
                      className="flex-1 px-3 py-2 rounded-xl border border-gray-300 text-sm focus:border-[#0D47A1] outline-none bg-white"
                    />
                    <label className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#0D47A1] hover:bg-blue-800 text-sm font-semibold text-white cursor-pointer transition-colors whitespace-nowrap">
                      <Upload size={16} />
                      {uploadingField === 'faviconUrl' ? 'Enviando...' : 'Enviar favicon'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/x-icon,.ico"
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          handleImageUpload('faviconUrl', file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-6">
                {/* Hero Background */}
                <div className="bg-gray-50 p-5 rounded-2xl border border-gray-200 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-gray-900">Imagem Inicial (Capa)</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        images: {
                          ...prev.images,
                          heroBackground: DEFAULT_SITE_CONFIG.images.heroBackground,
                        },
                      }))
                    }
                    className="text-xs text-gray-500 hover:text-[#0D47A1] flex items-center gap-1"
                  >
                    <RotateCcw size={12} />
                    Padrão
                  </button>
                </div>

                <div className="aspect-video rounded-xl overflow-hidden bg-gray-200 border border-gray-300">
                  <img
                    src={draft.images.heroBackground}
                    alt="Prévia capa"
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-gray-600 uppercase">
                    URL da imagem
                  </label>
                  <input
                    type="text"
                    value={draft.images.heroBackground}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        images: { ...prev.images, heroBackground: e.target.value },
                      }))
                    }
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 text-sm focus:border-[#0D47A1] outline-none bg-white"
                  />
                </div>

                <label className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-gray-300 hover:border-[#0D47A1] text-sm font-semibold text-gray-700 cursor-pointer transition-colors">
                  <Upload size={16} />
                  {uploadingField === 'heroBackground' ? 'Enviando...' : 'Enviar do dispositivo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    disabled={uploadingField !== null}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      handleImageUpload('heroBackground', file);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {/* About Image */}
              <div className="bg-gray-50 p-5 rounded-2xl border border-gray-200 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-gray-900">Imagem Seção Sobre</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        images: {
                          ...prev.images,
                          aboutImage: DEFAULT_SITE_CONFIG.images.aboutImage,
                        },
                      }))
                    }
                    className="text-xs text-gray-500 hover:text-[#0D47A1] flex items-center gap-1"
                  >
                    <RotateCcw size={12} />
                    Padrão
                  </button>
                </div>

                <div className="aspect-video rounded-xl overflow-hidden bg-gray-200 border border-gray-300">
                  <img
                    src={draft.images.aboutImage}
                    alt="Prévia sobre"
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-gray-600 uppercase">
                    URL da imagem
                  </label>
                  <input
                    type="text"
                    value={draft.images.aboutImage}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        images: { ...prev.images, aboutImage: e.target.value },
                      }))
                    }
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 text-sm focus:border-[#0D47A1] outline-none bg-white"
                  />
                </div>

                <label className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-gray-300 hover:border-[#0D47A1] text-sm font-semibold text-gray-700 cursor-pointer transition-colors">
                  <Upload size={16} />
                  {uploadingField === 'aboutImage' ? 'Enviando...' : 'Enviar do dispositivo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    disabled={uploadingField !== null}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      handleImageUpload('aboutImage', file);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              </div>
            </div>
          )}

          {activeTab === 'team' && (
            <div className="space-y-6">
              <form
                onSubmit={handleAddMember}
                className="bg-blue-50/70 p-4 rounded-2xl border border-blue-100 grid sm:grid-cols-[1fr_1fr_auto] gap-3 items-end"
              >
                <div>
                  <label className="block text-xs font-semibold text-[#0D47A1] mb-1">
                    Nome do colaborador
                  </label>
                  <input
                    type="text"
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    placeholder="Ex: Dra. Ana"
                    className="w-full px-3 py-2 rounded-xl border border-blue-200 text-sm bg-white outline-none focus:border-[#0D47A1]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0D47A1] mb-1">
                    Cargo / Especialidade
                  </label>
                  <input
                    type="text"
                    value={newMemberRole}
                    onChange={(e) => setNewMemberRole(e.target.value)}
                    placeholder="Ex: Ortodontia"
                    className="w-full px-3 py-2 rounded-xl border border-blue-200 text-sm bg-white outline-none focus:border-[#0D47A1]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#0D47A1] text-white text-sm font-bold hover:bg-blue-800 transition-colors flex items-center justify-center gap-1.5"
                >
                  <Plus size={16} />
                  Adicionar
                </button>
              </form>

              <div className="space-y-3">
                {draft.team.map((member) => (
                  <div
                    key={member.id}
                    className="grid sm:grid-cols-[1fr_1fr_auto] gap-3 items-center p-3 rounded-2xl bg-gray-50 border border-gray-200"
                  >
                    <input
                      type="text"
                      value={member.name}
                      onChange={(e) => handleUpdateMember(member.id, 'name', e.target.value)}
                      className="px-3 py-2 rounded-xl border border-gray-300 text-sm bg-white outline-none focus:border-[#0D47A1] font-medium"
                      placeholder="Nome"
                    />
                    <input
                      type="text"
                      value={member.role}
                      onChange={(e) => handleUpdateMember(member.id, 'role', e.target.value)}
                      className="px-3 py-2 rounded-xl border border-gray-300 text-sm bg-white outline-none focus:border-[#0D47A1]"
                      placeholder="Cargo / Especialidade"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(member.id)}
                      className="p-2 rounded-xl text-red-600 hover:bg-red-50 transition-colors justify-self-end"
                      title="Remover colaborador"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                ))}
                {draft.team.length === 0 && (
                  <p className="text-center text-sm text-gray-500 py-6">
                    Nenhum colaborador cadastrado. Adicione um acima.
                  </p>
                )}
              </div>
            </div>
          )}

          {activeTab === 'hours' && (
            <div className="space-y-6">
              <form
                onSubmit={handleAddHour}
                className="bg-blue-50/70 p-4 rounded-2xl border border-blue-100 grid sm:grid-cols-[1fr_1fr_auto_auto] gap-3 items-end"
              >
                <div>
                  <label className="block text-xs font-semibold text-[#0D47A1] mb-1">
                    Dia / Período
                  </label>
                  <input
                    type="text"
                    value={newHourDay}
                    onChange={(e) => setNewHourDay(e.target.value)}
                    placeholder="Ex: Feriados"
                    className="w-full px-3 py-2 rounded-xl border border-blue-200 text-sm bg-white outline-none focus:border-[#0D47A1]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0D47A1] mb-1">
                    Horário
                  </label>
                  <input
                    type="text"
                    value={newHourTime}
                    onChange={(e) => setNewHourTime(e.target.value)}
                    placeholder="Ex: 09h às 13h ou Fechado"
                    className="w-full px-3 py-2 rounded-xl border border-blue-200 text-sm bg-white outline-none focus:border-[#0D47A1]"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newHourClosed}
                    onChange={(e) => setNewHourClosed(e.target.checked)}
                    className="rounded border-gray-300"
                  />
                  Fechado
                </label>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#0D47A1] text-white text-sm font-bold hover:bg-blue-800 transition-colors flex items-center justify-center gap-1.5"
                >
                  <Plus size={16} />
                  Adicionar
                </button>
              </form>

              <div className="space-y-3">
                {draft.hours.map((item) => (
                  <div
                    key={item.id}
                    className="grid sm:grid-cols-[1fr_1fr_auto_auto] gap-3 items-center p-3 rounded-2xl bg-gray-50 border border-gray-200"
                  >
                    <input
                      type="text"
                      value={item.day}
                      onChange={(e) => handleUpdateHour(item.id, 'day', e.target.value)}
                      className="px-3 py-2 rounded-xl border border-gray-300 text-sm bg-white outline-none focus:border-[#0D47A1] font-medium"
                      placeholder="Dia / Período"
                    />
                    <input
                      type="text"
                      value={item.time}
                      onChange={(e) => handleUpdateHour(item.id, 'time', e.target.value)}
                      className="px-3 py-2 rounded-xl border border-gray-300 text-sm bg-white outline-none focus:border-[#0D47A1]"
                      placeholder="Horário"
                    />
                    <label className="flex items-center gap-2 text-xs font-semibold text-gray-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.closed}
                        onChange={(e) => handleUpdateHour(item.id, 'closed', e.target.checked)}
                        className="rounded border-gray-300"
                      />
                      Fechado
                    </label>
                    <button
                      type="button"
                      onClick={() => handleRemoveHour(item.id)}
                      className="p-2 rounded-xl text-red-600 hover:bg-red-50 transition-colors justify-self-end"
                      title="Remover horário"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'security' && !envManaged && (
            <form
              onSubmit={handleChangePassword}
              className="max-w-md bg-gray-50 p-5 rounded-2xl border border-gray-200 space-y-4"
            >
              <h3 className="font-bold text-gray-900">Alterar senha do painel</h3>
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-gray-600 uppercase">
                  Senha atual
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-300 text-sm bg-white outline-none focus:border-[#0D47A1]"
                  required
                />
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-gray-600 uppercase">
                  Nova senha (mínimo 10 caracteres)
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-300 text-sm bg-white outline-none focus:border-[#0D47A1]"
                  minLength={10}
                  required
                />
              </div>
              <button
                type="submit"
                disabled={changingPassword}
                className="px-4 py-2.5 rounded-xl bg-[#0D47A1] text-white text-sm font-bold hover:bg-blue-800 transition-colors"
              >
                {changingPassword ? 'Atualizando...' : 'Atualizar senha'}
              </button>
            </form>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setDraft(JSON.parse(JSON.stringify(DEFAULT_SITE_CONFIG)) as SiteConfig)}
            className="px-4 py-2 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-200 transition-colors flex items-center gap-2"
          >
            <RotateCcw size={16} />
            Restaurar padrão
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-semibold text-gray-700 hover:bg-gray-200 transition-colors"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-[#0D47A1] text-white text-sm font-bold hover:bg-blue-800 transition-colors shadow-lg flex items-center gap-2 disabled:opacity-60"
            >
              <Save size={16} />
              {saving ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

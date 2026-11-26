import React, { useEffect, useState } from "react";
import {
  BaseFontSizeOption,
  DEFAULT_SYSTEM_SETTINGS,
  firebaseClient,
  subscribeAuth,
  SystemSettings,
  User,
} from "@/api/firebaseClient";
import { useGeolocation } from "@/utils/useGeolocation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  SlidersHorizontal,
  Globe,
  MapPin,
  Layers,
  Palette,
  Save,
  RotateCcw,
  Plus,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldAlert,
  LocateFixed,
  Database,
  LogIn,
} from "lucide-react";

type SettingsSection = "identity" | "geo" | "modules" | "appearance";

export default function AdminSystemSettings() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeSection, setActiveSection] = useState<SettingsSection>("identity");
  const [form, setForm] = useState<SystemSettings>({ ...DEFAULT_SYSTEM_SETTINGS });
  const [newCategory, setNewCategory] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const { coords, error: geoError, isLoading: isLocating, requestLocation } = useGeolocation();

  useEffect(() => {
    const unsub = subscribeAuth((u, ready) => {
      setUser(u);
      setAuthReady(ready);
    });
    return unsub;
  }, []);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    firebaseClient.settings
      .get()
      .then((loaded) => {
        if (active) setForm(loaded);
      })
      .catch(() => {
        if (active) setForm({ ...DEFAULT_SYSTEM_SETTINGS });
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const isAdmin = user?.role === "admin";

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setFeedback(null);

    if (!form.platform_name.trim()) {
      setFeedback({ type: "error", message: "Informe o nome da plataforma." });
      return;
    }
    if (!form.default_city.trim()) {
      setFeedback({ type: "error", message: "Informe a cidade padrão." });
      return;
    }
    if (form.business_categories.length === 0) {
      setFeedback({
        type: "error",
        message: "Mantenha pelo menos uma categoria de negócio ativa.",
      });
      return;
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(form.primary_color) || !/^#[0-9a-fA-F]{6}$/.test(form.accent_color)) {
      setFeedback({
        type: "error",
        message: "As cores devem estar no formato hexadecimal completo (ex: #1e3a8a).",
      });
      return;
    }

    setIsSaving(true);
    try {
      const saved = await firebaseClient.settings.save({
        ...form,
        default_search_radius_km: Math.min(
          form.default_search_radius_km,
          form.max_search_radius_km
        ),
      });
      setForm(saved);
      setFeedback({
        type: "success",
        message: "Parâmetros salvos no Firebase e aplicados em todo o sistema.",
      });
    } catch {
      setFeedback({
        type: "error",
        message: "Não foi possível salvar os parâmetros. Verifique sua permissão de administrador.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    setFeedback(null);
    setIsSaving(true);
    try {
      const restored = await firebaseClient.settings.resetToDefaults();
      setForm(restored);
      setFeedback({
        type: "success",
        message: "Configurações padrão restauradas com sucesso.",
      });
    } catch {
      setFeedback({
        type: "error",
        message: "Erro ao restaurar os parâmetros padrão.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleUseCurrentGps = async () => {
    setFeedback(null);
    await requestLocation();
    let captured = coords;
    try {
      const saved = localStorage.getItem("bam_user_location");
      if (saved) {
        captured = JSON.parse(saved);
      }
    } catch {
      // ignore storage errors
    }
    if (captured) {
      setForm((prev) => ({
        ...prev,
        default_lat: parseFloat(captured.latitude.toFixed(5)),
        default_lng: parseFloat(captured.longitude.toFixed(5)),
      }));
      setFeedback({
        type: "success",
        message: "Coordenadas atuais capturadas nos campos padrão. Clique em Salvar Parâmetros para persistir.",
      });
    } else if (geoError) {
      setFeedback({
        type: "error",
        message: geoError,
      });
    }
  };

  const handleAddCategory = () => {
    const clean = newCategory.trim();
    if (!clean) return;
    if (form.business_categories.length >= 25) {
      setFeedback({
        type: "error",
        message: "Limite máximo de 25 categorias atingido.",
      });
      return;
    }
    if (
      form.business_categories.some(
        (c) => c.toLowerCase() === clean.toLowerCase()
      )
    ) {
      setNewCategory("");
      return;
    }
    setForm((prev) => ({
      ...prev,
      business_categories: [...prev.business_categories, clean.slice(0, 80)],
    }));
    setNewCategory("");
  };

  const handleRemoveCategory = (catToRemove: string) => {
    if (form.business_categories.length <= 1) {
      setFeedback({
        type: "error",
        message: "É obrigatório manter ao menos uma categoria cadastrada.",
      });
      return;
    }
    setForm((prev) => ({
      ...prev,
      business_categories: prev.business_categories.filter((c) => c !== catToRemove),
    }));
  };

  const handleSeedSampleData = async () => {
    setFeedback(null);
    setIsSeeding(true);
    try {
      const seeded = await firebaseClient.admin.seedSampleData();
      setFeedback({
        type: "success",
        message: seeded
          ? "Dados iniciais de demonstração gravados com sucesso no Firebase!"
          : "O banco de dados já possui negócios ativos cadastrados.",
      });
    } catch {
      setFeedback({
        type: "error",
        message: "Não foi possível executar a carga de dados iniciais.",
      });
    } finally {
      setIsSeeding(false);
    }
  };

  if (!authReady || isLoading) {
    return (
      <div className="p-12 flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="w-7 h-7 animate-spin text-blue-900" />
        <p className="text-sm font-medium">Carregando parâmetros do sistema...</p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="p-6 max-w-3xl mx-auto">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4 shadow-2xs">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Acesso Restrito a Administradores
          </h1>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Somente usuários com perfil de Administrador podem visualizar e alterar a parametrização global da plataforma.
          </p>
          {!user && (
            <Button
              onClick={() => firebaseClient.auth.redirectToLogin()}
              className="gap-2"
            >
              <LogIn className="w-4 h-4" />
              Entrar com Conta Administrador
            </Button>
          )}
        </div>
      </div>
    );
  }

  const sections: {
    id: SettingsSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "identity", label: "Identidade & Operação", icon: Globe },
    { id: "geo", label: "Mapa, GPS & CEP", icon: MapPin },
    { id: "modules", label: "Categorias & Módulos", icon: Layers },
    { id: "appearance", label: "Aparência & Manutenção", icon: Palette },
  ];

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <SlidersHorizontal className="w-6 h-6 text-orange-600" />
              Parametrização do Sistema
            </h1>
            <Badge variant="warning">Configuração Global</Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Centralize identidade, regras de negócios, geolocalização, categorias, módulos e aparência da plataforma.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={handleReset}
            disabled={isSaving}
            className="gap-1.5 text-sm"
          >
            <RotateCcw className="w-4 h-4" />
            Restaurar Padrões
          </Button>
          <Button
            type="button"
            onClick={() => handleSave()}
            disabled={isSaving}
            className="gap-1.5 text-sm bg-orange-600 hover:bg-orange-700 text-white"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            Salvar Parâmetros
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border text-sm ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Section Navigation Tabs */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-xl border border-slate-200 shadow-2xs">
        {sections.map((sec) => {
          const isActive = activeSection === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveSection(sec.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                isActive
                  ? "bg-orange-50 text-orange-800 border border-orange-200"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <sec.icon
                className={`w-4 h-4 ${
                  isActive ? "text-orange-600" : "text-slate-400"
                }`}
              />
              <span>{sec.label}</span>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {activeSection === "identity" && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Identidade & Canais de Suporte
              </h2>
              <p className="text-xs text-slate-500">
                Informações exibidas no cabeçalho, título da página e canais oficiais de contato.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Nome da Plataforma *
                </label>
                <input
                  type="text"
                  maxLength={80}
                  required
                  value={form.platform_name}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, platform_name: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Subtítulo / Slogan
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={form.platform_tagline}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, platform_tagline: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  E-mail de Suporte
                </label>
                <input
                  type="email"
                  maxLength={200}
                  value={form.support_email}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, support_email: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  WhatsApp de Suporte
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={form.support_whatsapp}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, support_whatsapp: e.target.value }))
                  }
                  placeholder="(11) 99999-0000"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 flex items-start justify-between gap-4">
              <div>
                <p className="font-semibold text-sm text-amber-950">
                  Modo Manutenção da Plataforma
                </p>
                <p className="text-xs text-amber-800 mt-0.5">
                  Exibe um banner global informando aos visitantes que o sistema está passando por ajustes programados.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer shrink-0 pt-0.5">
                <input
                  type="checkbox"
                  checked={form.maintenance_mode}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      maintenance_mode: e.target.checked,
                    }))
                  }
                  className="w-5 h-5 text-orange-600 rounded border-amber-400 cursor-pointer"
                />
                <span className="text-xs font-bold text-amber-950">
                  {form.maintenance_mode ? "Ativo" : "Desativado"}
                </span>
              </label>
            </div>
          </div>
        )}

        {activeSection === "geo" && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Geolocalização, Mapa & CEP
                </h2>
                <p className="text-xs text-slate-500">
                  Parâmetros iniciais do Google Maps, captura de GPS do dispositivo e preenchimento via CEP.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isLocating}
                onClick={handleUseCurrentGps}
                className="gap-1.5 text-xs shrink-0"
              >
                {isLocating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LocateFixed className="w-3.5 h-3.5 text-orange-600" />
                )}
                Capturar GPS Atual nos Padrões
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Cidade Padrão *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={form.default_city}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, default_city: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Latitude Padrão
                </label>
                <input
                  type="number"
                  step="0.00001"
                  min={-90}
                  max={90}
                  value={form.default_lat}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      default_lat: parseFloat(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg font-mono focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Longitude Padrão
                </label>
                <input
                  type="number"
                  step="0.00001"
                  min={-180}
                  max={180}
                  value={form.default_lng}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      default_lng: parseFloat(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg font-mono focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Raio Padrão do Mapa (km)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={form.default_search_radius_km}
                  onChange={(e) => {
                    const val = Math.max(1, Math.min(100, parseInt(e.target.value, 10) || 1));
                    setForm((prev) => ({
                      ...prev,
                      default_search_radius_km: Math.min(val, prev.max_search_radius_km),
                    }));
                  }}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Raio Máximo Permitido (km)
                </label>
                <input
                  type="number"
                  min={5}
                  max={200}
                  value={form.max_search_radius_km}
                  onChange={(e) => {
                    const maxVal = Math.max(5, Math.min(200, parseInt(e.target.value, 10) || 5));
                    setForm((prev) => ({
                      ...prev,
                      max_search_radius_km: maxVal,
                      default_search_radius_km: Math.min(prev.default_search_radius_km, maxVal),
                    }));
                  }}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Zoom Inicial do Mapa (5 - 20)
                </label>
                <input
                  type="number"
                  min={5}
                  max={20}
                  value={form.default_map_zoom}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      default_map_zoom: Math.max(5, Math.min(20, parseInt(e.target.value, 10) || 14)),
                    }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <label className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-semibold text-sm text-slate-900">
                    Capturar GPS Automaticamente no Mapa
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Solicita a localização atual do dispositivo assim que o usuário abre o Mapa.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.auto_capture_gps}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      auto_capture_gps: e.target.checked,
                    }))
                  }
                  className="w-5 h-5 text-orange-600 rounded mt-0.5 cursor-pointer"
                />
              </label>

              <label className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-semibold text-sm text-slate-900">
                    Busca Automática de Endereço por CEP
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Habilita o preenchimento automático de rua, bairro, cidade e coordenadas via CEP.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.enable_cep_lookup}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      enable_cep_lookup: e.target.checked,
                    }))
                  }
                  className="w-5 h-5 text-orange-600 rounded mt-0.5 cursor-pointer"
                />
              </label>
            </div>
          </div>
        )}

        {activeSection === "modules" && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Categorias de Negócios & Regras de Módulos
              </h2>
              <p className="text-xs text-slate-500">
                Defina as categorias disponíveis no catálogo, fluxo de aprovação e ativação dos módulos da plataforma.
              </p>
            </div>

            {/* Categories manager */}
            <div className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex items-center justify-between">
                <label className="text-sm font-semibold text-slate-800">
                  Categorias Oficiais ({form.business_categories.length}/25)
                </label>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={80}
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCategory();
                    }
                  }}
                  placeholder="Nova categoria (ex: Gastronomia & Delivery)"
                  className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
                <Button
                  type="button"
                  onClick={handleAddCategory}
                  className="gap-1.5 text-sm shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Adicionar
                </Button>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {form.business_categories.map((cat) => (
                  <span
                    key={cat}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 shadow-2xs"
                  >
                    <span>{cat}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCategory(cat)}
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                      title={`Remover ${cat}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            {/* Business Registration & Workflow */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                <label className="block font-semibold text-sm text-slate-900">
                  Status Inicial ao Cadastrar Negócio
                </label>
                <p className="text-xs text-slate-500">
                  Escolha se novos negócios aparecem imediatamente no catálogo ou passam por moderação.
                </p>
                <select
                  value={form.default_business_status}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      default_business_status:
                        e.target.value === "pending" ? "pending" : "active",
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-orange-500 focus:outline-none"
                >
                  <option value="active">Ativo (Publicação Imediata)</option>
                  <option value="pending">Pendente (Moderação Admin)</option>
                </select>
              </div>

              <label className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-semibold text-sm text-slate-900">
                    Permitir Cadastro Público de Negócios
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Quando desativado, apenas administradores visualizam o botão de cadastrar novos negócios.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.allow_public_business_registration}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      allow_public_business_registration: e.target.checked,
                    }))
                  }
                  className="w-5 h-5 text-orange-600 rounded mt-0.5 cursor-pointer"
                />
              </label>

              <label className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-semibold text-sm text-slate-900">
                    Módulo de Parcerias B2B
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Exibe a aba de parcerias e fornecedores nos perfis dos estabelecimentos.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.enable_b2b_relationships}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      enable_b2b_relationships: e.target.checked,
                    }))
                  }
                  className="w-5 h-5 text-orange-600 rounded mt-0.5 cursor-pointer"
                />
              </label>

              <label className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-semibold text-sm text-slate-900">
                    Módulo de Agendamento de Serviços
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Permite que clientes solicitem agendamentos diretamente nas páginas de serviços.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.enable_service_bookings}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      enable_service_bookings: e.target.checked,
                    }))
                  }
                  className="w-5 h-5 text-orange-600 rounded mt-0.5 cursor-pointer"
                />
              </label>

              <label className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-start justify-between gap-3 cursor-pointer md:col-span-2">
                <div>
                  <p className="font-semibold text-sm text-slate-900">
                    Exigir Autenticação Google para Avaliações
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Mantém as regras de segurança do Firebase garantindo que cada avaliação e voto útil pertença a uma conta verificada.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.require_login_for_reviews}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      require_login_for_reviews: e.target.checked,
                    }))
                  }
                  className="w-5 h-5 text-orange-600 rounded mt-0.5 cursor-pointer"
                />
              </label>
            </div>
          </div>
        )}

        {activeSection === "appearance" && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Aparência, Tipografia & Dados Iniciais
              </h2>
              <p className="text-xs text-slate-500">
                Ajuste o tamanho global das fontes, paleta da marca e utilitários de inicialização do banco de dados.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Tamanho Base da Fonte
                </label>
                <select
                  value={form.base_font_size}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      base_font_size: e.target.value as BaseFontSizeOption,
                    }))
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-orange-500 focus:outline-none"
                >
                  <option value="normal">Normal (16px)</option>
                  <option value="large">Grande — Padrão Atual (18px)</option>
                  <option value="extra_large">Extra Grande (20px)</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Cor Primária da Marca
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={form.primary_color}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, primary_color: e.target.value }))
                    }
                    className="w-11 h-10 p-1 border border-slate-300 rounded-lg cursor-pointer bg-white"
                  />
                  <input
                    type="text"
                    maxLength={7}
                    value={form.primary_color}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, primary_color: e.target.value }))
                    }
                    className="flex-1 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Cor de Destaque (Acento)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={form.accent_color}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, accent_color: e.target.value }))
                    }
                    className="w-11 h-10 p-1 border border-slate-300 rounded-lg cursor-pointer bg-white"
                  />
                  <input
                    type="text"
                    maxLength={7}
                    value={form.accent_color}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, accent_color: e.target.value }))
                    }
                    className="flex-1 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="font-semibold text-sm text-slate-900 flex items-center gap-2">
                  <Database className="w-4 h-4 text-blue-800" />
                  Inicialização de Dados de Demonstração
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Caso o catálogo esteja vazio no Firebase, popula negócios, produtos, serviços, avaliações e parcerias iniciais.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSeeding}
                onClick={handleSeedSampleData}
                className="gap-1.5 shrink-0"
              >
                {isSeeding ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Database className="w-4 h-4 text-blue-800" />
                )}
                Popular Dados Iniciais
              </Button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}

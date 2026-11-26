import React, { useState, useEffect, useRef } from "react";
import { Business, firebaseClient } from "@/api/firebaseClient";
import { useSystemSettings } from "@/utils/useSystemSettings";
import { Button } from "@/components/ui/button";
import {
  X,
  Building2,
  MapPin,
  Phone,
  Globe,
  Tag,
  Search,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

interface BusinessModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (business: Business) => void;
  businessToEdit?: Business | null;
}

function formatCep(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length > 5) {
    return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  }
  return digits;
}

export const BusinessModal: React.FC<BusinessModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  businessToEdit,
}) => {
  const settings = useSystemSettings();
  const [name, setName] = useState("");
  const [category, setCategory] = useState(
    settings.business_categories[0] || "Alimentação & Café"
  );
  const [description, setDescription] = useState("");
  const [cep, setCep] = useState("");
  const [address, setAddress] = useState("");
  const [neighborhood, setNeighborhood] = useState("Pinheiros");
  const [city, setCity] = useState(settings.default_city);
  const [phone, setPhone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [website, setWebsite] = useState("");
  const [priceLevel, setPriceLevel] = useState<"$" | "$$" | "$$$">("$$");
  const [hours, setHours] = useState("Segunda a Sábado: 09:00 - 19:00");
  const [tagsInput, setTagsInput] = useState("");
  const [isVerified, setIsVerified] = useState(true);
  const [resolvedCoords, setResolvedCoords] = useState<{ lat: number; lng: number } | null>(null);

  const [isAdmin, setIsAdmin] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSearchingCep, setIsSearchingCep] = useState(false);
  const [cepStatus, setCepStatus] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const addressInputRef = useRef<HTMLInputElement>(null);
  const lastFetchedCepRef = useRef<string>("");

  useEffect(() => {
    setCepStatus(null);
    setFormError(null);
    lastFetchedCepRef.current = "";

    firebaseClient.auth.me().then((u) => {
      const adminFlag = u?.role === "admin";
      setIsAdmin(adminFlag);
      if (!businessToEdit) {
        setIsVerified(adminFlag);
      }
    });

    if (businessToEdit) {
      setName(businessToEdit.name);
      setCategory(businessToEdit.category);
      setDescription(businessToEdit.description);
      setCep(businessToEdit.cep ? formatCep(businessToEdit.cep) : "");
      setAddress(businessToEdit.address);
      setNeighborhood(businessToEdit.neighborhood);
      setCity(businessToEdit.city);
      setPhone(businessToEdit.phone);
      setWhatsapp(businessToEdit.whatsapp);
      setWebsite(businessToEdit.website);
      setPriceLevel(businessToEdit.price_level);
      setHours(businessToEdit.hours);
      setTagsInput(businessToEdit.tags.join(", "));
      setIsVerified(businessToEdit.is_verified);
      setResolvedCoords(businessToEdit.coordinates);
    } else {
      setName("");
      setCategory(settings.business_categories[0] || "Alimentação & Café");
      setDescription("");
      setCep("");
      setAddress("");
      setNeighborhood("Pinheiros");
      setCity(settings.default_city);
      setPhone("(11) 3210-9988");
      setWhatsapp("(11) 98765-4321");
      setWebsite("https://meunegocio.com.br");
      setPriceLevel("$$");
      setHours("Segunda a Sábado: 09:00 - 19:00");
      setTagsInput("Local, Atendimento Rápido, Wi-Fi");
      setIsVerified(false);
      setResolvedCoords(null);
    }
  }, [businessToEdit, isOpen, settings.business_categories, settings.default_city]);

  if (!isOpen) return null;

  const lookupCep = async (rawCep: string) => {
    const cleanCep = rawCep.replace(/\D/g, "");
    if (cleanCep.length !== 8) {
      setCepStatus({
        type: "error",
        message: "Informe um CEP válido com 8 dígitos.",
      });
      return;
    }

    lastFetchedCepRef.current = cleanCep;
    setIsSearchingCep(true);
    setCepStatus(null);

    try {
      let street = "";
      let district = "";
      let cityState = "";
      let coords: { lat: number; lng: number } | null = null;

      // Primary lookup: ViaCEP
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        const viaCepRes = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`, {
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (viaCepRes.ok) {
          const data = await viaCepRes.json();
          if (data && !data.erro) {
            street = data.logradouro || "";
            district = data.bairro || "";
            if (data.localidade) {
              cityState = data.uf ? `${data.localidade} - ${data.uf}` : data.localidade;
            }
          }
        }
      } catch {
        // Fall through to BrasilAPI fallback
      }

      // Secondary lookup / fallback + coordinates: BrasilAPI v2
      if (!cityState) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        const brasilRes = await fetch(`https://brasilapi.com.br/api/cep/v2/${cleanCep}`, {
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (brasilRes.ok) {
          const bData = await brasilRes.json();
          street = bData.street || street;
          district = bData.neighborhood || district;
          if (bData.city) {
            cityState = bData.state ? `${bData.city} - ${bData.state}` : bData.city;
          }
          const lat = parseFloat(bData.location?.coordinates?.latitude);
          const lng = parseFloat(bData.location?.coordinates?.longitude);
          if (!isNaN(lat) && !isNaN(lng)) {
            coords = { lat, lng };
          }
        }
      }

      if (!cityState && !street) {
        setCepStatus({
          type: "error",
          message: "CEP não encontrado. Verifique os números e tente novamente.",
        });
        setIsSearchingCep(false);
        return;
      }

      if (street) setAddress(street);
      if (district) setNeighborhood(district);
      if (cityState) setCity(cityState);

      // Try to geocode street/city if coordinates were not provided
      if (!coords && (street || cityState)) {
        try {
          const query = [street, district, cityState, "Brasil"].filter(Boolean).join(", ");
          const geoController = new AbortController();
          const geoTimeout = setTimeout(() => geoController.abort(), 3500);
          const geoRes = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`,
            { signal: geoController.signal }
          );
          clearTimeout(geoTimeout);
          if (geoRes.ok) {
            const geoJson = await geoRes.json();
            if (Array.isArray(geoJson) && geoJson.length > 0) {
              const lat = parseFloat(geoJson[0].lat);
              const lng = parseFloat(geoJson[0].lon);
              if (!isNaN(lat) && !isNaN(lng)) {
                coords = { lat, lng };
              }
            }
          }
        } catch {
          // Optional geocoding fallback
        }
      }

      if (coords) {
        setResolvedCoords(coords);
      }

      setCepStatus({
        type: "success",
        message: street
          ? "Endereço localizado! Acrescente o número do imóvel se desejar."
          : "Cidade e CEP localizados! Preencha o logradouro e número.",
      });

      setTimeout(() => {
        addressInputRef.current?.focus();
      }, 50);
    } catch {
      setCepStatus({
        type: "error",
        message: "Erro ao consultar o CEP. Preencha o endereço manualmente.",
      });
    } finally {
      setIsSearchingCep(false);
    }
  };

  const handleCepChange = (value: string) => {
    const formatted = formatCep(value);
    setCep(formatted);
    const digits = formatted.replace(/\D/g, "");
    if (digits.length < 8) {
      setCepStatus(null);
      lastFetchedCepRef.current = "";
    } else if (digits.length === 8 && digits !== lastFetchedCepRef.current) {
      lookupCep(digits);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setFormError(null);

    const user = await firebaseClient.auth.me();
    if (!user) {
      firebaseClient.auth.redirectToLogin();
      setFormError("Conecte sua conta Google para cadastrar ou editar um negócio.");
      return;
    }

    const tags = tagsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 10);

    const fallbackCoords = {
      lat: settings.default_lat + (Math.random() - 0.5) * 0.02,
      lng: settings.default_lng + (Math.random() - 0.5) * 0.02,
    };

    setIsSaving(true);
    try {
      if (businessToEdit) {
        const updated = await firebaseClient.businesses.update(businessToEdit.id, {
          name,
          category,
          description,
          cep: cep || undefined,
          address,
          neighborhood,
          city,
          phone,
          whatsapp,
          website,
          price_level: priceLevel,
          hours,
          tags,
          ...(isAdmin ? { is_verified: isVerified } : {}),
          coordinates: resolvedCoords || businessToEdit.coordinates,
        });
        onSaved(updated);
      } else {
        const created = await firebaseClient.businesses.create({
          name,
          category,
          description,
          cep: cep || undefined,
          address,
          neighborhood,
          city,
          phone,
          whatsapp,
          website,
          price_level: priceLevel,
          is_verified: isAdmin ? isVerified : false,
          is_open: true,
          hours,
          image_url: "",
          coordinates: resolvedCoords || fallbackCoords,
          owner_id: user.id,
          status: settings.default_business_status,
          tags,
        });
        onSaved(created);
      }
      onClose();
    } catch {
      setFormError(
        "Não foi possível salvar o negócio. Verifique suas permissões e tente novamente."
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
        <div className="p-6 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-blue-100 text-blue-800 flex items-center justify-center">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-slate-900">
                {businessToEdit ? "Editar Negócio" : "Cadastrar Novo Negócio"}
              </h3>
              <p className="text-sm text-slate-500">
                Preencha as informações para listar no BusinessAroundMe
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5 flex-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                Nome do Negócio *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Padaria Bella Vista"
                className="w-full px-3.5 py-2.5 text-base border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                Categoria *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 text-base border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-none bg-white"
              >
                {Array.from(
                  new Set([
                    ...settings.business_categories,
                    ...(businessToEdit?.category ? [businessToEdit.category] : []),
                  ])
                ).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">
              Descrição do Estabelecimento
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Descreva a história, especialidades e diferenciais do local..."
              className="w-full px-3.5 py-2.5 text-base border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-none"
            />
          </div>

          {/* CEP Lookup Box */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="sm:w-52">
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  {settings.enable_cep_lookup ? "CEP (Busca Automática)" : "CEP"}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={9}
                  value={cep}
                  onChange={(e) => {
                    if (settings.enable_cep_lookup) {
                      handleCepChange(e.target.value);
                    } else {
                      setCep(formatCep(e.target.value));
                    }
                  }}
                  onKeyDown={(e) => {
                    if (settings.enable_cep_lookup && e.key === "Enter") {
                      e.preventDefault();
                      lookupCep(cep);
                    }
                  }}
                  placeholder="00000-000"
                  className="w-full px-3.5 py-2.5 text-base font-mono border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>

              {settings.enable_cep_lookup && (
                <Button
                  type="button"
                  variant="default"
                  onClick={() => lookupCep(cep)}
                  disabled={isSearchingCep || cep.replace(/\D/g, "").length !== 8}
                  className="h-11 px-4 text-sm font-semibold shrink-0"
                >
                  {isSearchingCep ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Buscando CEP...
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4" />
                      Localizar Endereço
                    </>
                  )}
                </Button>
              )}
            </div>

            {settings.enable_cep_lookup && cepStatus && (
              <div
                className={`flex items-center gap-2 text-sm px-3 py-2 rounded-lg border ${
                  cepStatus.type === "success"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-red-50 border-red-200 text-red-700"
                }`}
              >
                {cepStatus.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                )}
                <span>{cepStatus.message}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-3">
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  <MapPin className="inline w-4 h-4 mr-1 text-orange-500" /> Endereço Completo (Rua / Avenida e Número)
                </label>
                <input
                  ref={addressInputRef}
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Ex: Rua Oscar Freire, 1120"
                  className="w-full px-3.5 py-2.5 text-base border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>

              <div className="md:col-span-1">
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Bairro
                </label>
                <input
                  type="text"
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  placeholder="Ex: Pinheiros"
                  className="w-full px-3.5 py-2.5 text-base border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Cidade - UF
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Ex: São Paulo - SP"
                  className="w-full px-3.5 py-2.5 text-base border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                <Phone className="inline w-4 h-4 mr-1" /> Telefone
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(11) 3333-4444"
                className="w-full px-3.5 py-2.5 text-base border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                WhatsApp
              </label>
              <input
                type="text"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="(11) 99999-8888"
                className="w-full px-3.5 py-2.5 text-base border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                <Globe className="inline w-4 h-4 mr-1" /> Website
              </label>
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://..."
                className="w-full px-3.5 py-2.5 text-base border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                Horário de Funcionamento
              </label>
              <input
                type="text"
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                placeholder="Ex: Seg a Sex: 08h - 18h"
                className="w-full px-3.5 py-2.5 text-base border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                Faixa de Preço
              </label>
              <div className="flex gap-2">
                {(["$", "$$", "$$$"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setPriceLevel(lvl)}
                    className={`flex-1 py-2.5 text-base font-semibold rounded-lg border transition-all cursor-pointer ${
                      priceLevel === lvl
                        ? "bg-blue-900 text-white border-blue-900"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">
              <Tag className="inline w-4 h-4 mr-1" /> Tags / Palavras-chave (separadas por vírgula)
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Café, Wi-Fi, Pet Friendly, Estacionamento"
              className="w-full px-3.5 py-2.5 text-base border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-none"
            />
          </div>

          {isAdmin && (
            <div className="flex items-center gap-2.5 pt-1">
              <input
                type="checkbox"
                id="is_verified"
                checked={isVerified}
                onChange={(e) => setIsVerified(e.target.checked)}
                className="w-4 h-4 text-blue-600 rounded-sm border-slate-300 focus:ring-blue-500 cursor-pointer"
              />
              <label htmlFor="is_verified" className="text-base text-slate-700 cursor-pointer select-none">
                Selo de Negócio Verificado pela Plataforma
              </label>
            </div>
          )}

          {formError && (
            <div className="flex items-center gap-2 text-sm px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{formError}</span>
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSaving} className="text-base px-5 py-2.5 h-auto">
              Cancelar
            </Button>
            <Button type="submit" variant="default" disabled={isSaving} className="text-base px-5 py-2.5 h-auto gap-2">
              {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              {businessToEdit ? "Salvar Alterações" : "Cadastrar Negócio"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};

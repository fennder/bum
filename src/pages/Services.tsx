import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { firebaseClient, subscribeAuth, Service, Business, User } from "@/api/firebaseClient";
import { createPageUrl, formatCurrency } from "@/utils";
import { useSystemSettings } from "@/utils/useSystemSettings";
import { Button } from "@/components/ui/button";
import {
  Briefcase,
  Search,
  Plus,
  Clock,
  Building2,
  CheckCircle,
  X,
  AlertCircle,
  Loader2,
} from "lucide-react";

export default function Services() {
  const settings = useSystemSettings();
  const [services, setServices] = useState<Service[]>([]);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedBizId, setSelectedBizId] = useState("all");

  // Booking modal
  const [bookingModalService, setBookingModalService] = useState<Service | null>(null);
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [bookingDate, setBookingDate] = useState("2026-11-28");
  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);

  // New service modal
  const [isNewServiceModalOpen, setIsNewServiceModalOpen] = useState(false);
  const [newServName, setNewServName] = useState("");
  const [newServPrice, setNewServPrice] = useState("");
  const [newServDuration, setNewServDuration] = useState("1 hora");
  const [newServBizId, setNewServBizId] = useState("");
  const [newServDesc, setNewServDesc] = useState("");
  const [serviceError, setServiceError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeAuth((u) => {
      setUser(u);
    });
    return unsub;
  }, []);

  useEffect(() => {
    loadData();
  }, [selectedBizId]);

  const editableBusinesses = businesses.filter(
    (b) => user?.role === "admin" || (user && b.owner_id === user.id)
  );

  const loadData = async () => {
    const bList = await firebaseClient.businesses.list();
    setBusinesses(bList);
    const sList = await firebaseClient.services.list(
      selectedBizId === "all" ? undefined : selectedBizId
    );
    setServices(sList);
  };

  const openNewServiceModal = () => {
    if (!user) {
      firebaseClient.auth.redirectToLogin();
      return;
    }
    setServiceError(null);
    if (editableBusinesses.length > 0 && !newServBizId) {
      setNewServBizId(editableBusinesses[0].id);
    }
    setIsNewServiceModalOpen(true);
  };

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newServName.trim() || !newServBizId) return;
    setServiceError(null);

    const targetBiz = businesses.find((b) => b.id === newServBizId);
    try {
      const created = await firebaseClient.services.create({
        business_id: newServBizId,
        business_name: targetBiz ? targetBiz.name : "Negócio Local",
        name: newServName,
        description: newServDesc,
        price: parseFloat(newServPrice) || 120.0,
        duration: newServDuration,
        category: "Serviços Especializados",
        is_available: true,
      });

      setServices([created, ...services]);
      setIsNewServiceModalOpen(false);
      setNewServName("");
      setNewServPrice("");
      setNewServDesc("");
    } catch {
      setServiceError(
        "Você só pode cadastrar serviços para estabelecimentos que gerencia."
      );
    }
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingModalService) return;
    setBookingError(null);

    if (!user) {
      firebaseClient.auth.redirectToLogin();
      setBookingError("Entre com sua conta Google para confirmar o agendamento.");
      return;
    }

    setBookingSubmitting(true);
    try {
      const targetBiz = businesses.find(
        (b) => b.id === bookingModalService.business_id
      );
      await firebaseClient.bookings.create({
        service_id: bookingModalService.id,
        service_name: bookingModalService.name,
        business_id: bookingModalService.business_id,
        business_name: bookingModalService.business_name,
        business_owner_id: targetBiz?.owner_id,
        client_name: clientName,
        client_phone: clientPhone,
        booking_date: bookingDate,
      });

      setBookingSuccess(true);
      setTimeout(() => {
        setBookingSuccess(false);
        setBookingModalService(null);
      }, 2200);
    } catch {
      setBookingError("Erro ao salvar o agendamento. Tente novamente.");
    } finally {
      setBookingSubmitting(false);
    }
  };

  const filtered = services.filter((s) => {
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return (
      s.name.toLowerCase().includes(term) ||
      s.description.toLowerCase().includes(term) ||
      s.business_name.toLowerCase().includes(term) ||
      s.category.toLowerCase().includes(term)
    );
  });

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Briefcase className="w-6 h-6 text-blue-900" />
            Serviços & Profissionais Locais
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Contrate serviços técnicos, bem-estar, veterinários e empresariais de confiança
          </p>
        </div>

        <Button
          onClick={openNewServiceModal}
          className="gap-1.5 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Novo Serviço
        </Button>
      </div>

      {/* Search and Filters */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por mecânica, salas de reunião, banho e tosa, pilates..."
            className="w-full pl-10 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-none"
          />
        </div>

        <div className="w-full md:w-64">
          <select
            value={selectedBizId}
            onChange={(e) => setSelectedBizId(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-600 focus:outline-none bg-white"
          >
            <option value="all">Todos os Estabelecimentos</option>
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Services Grid */}
      {filtered.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-xl border border-slate-200 space-y-3">
          <Briefcase className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-semibold text-slate-800">
            Nenhum serviço encontrado
          </h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Tente buscar com outros termos ou altere o estabelecimento.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((srv) => (
            <div
              key={srv.id}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs hover:shadow-md transition-shadow flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md">
                    {srv.category}
                  </span>
                  <span className="font-bold text-base text-slate-900 tabular-nums">
                    {formatCurrency(srv.price)}
                  </span>
                </div>

                <h3 className="font-bold text-sm text-slate-900">{srv.name}</h3>
                <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
                  {srv.description}
                </p>

                <div className="flex items-center gap-1.5 text-xs text-slate-400 pt-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Duração média: {srv.duration}</span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
                <Link
                  to={createPageUrl("BusinessDetail", { id: srv.business_id })}
                  className="flex items-center gap-1.5 text-slate-600 hover:text-blue-900 transition-colors font-medium truncate"
                >
                  <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{srv.business_name}</span>
                </Link>

                <div className="flex items-center justify-between pt-1">
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-sm flex items-center gap-1 ${
                      settings.enable_service_bookings
                        ? "text-emerald-700 bg-emerald-50"
                        : "text-slate-600 bg-slate-100"
                    }`}
                  >
                    <CheckCircle className="w-3 h-3" />{" "}
                    {settings.enable_service_bookings ? "Agenda Aberta" : "Consulta Direta"}
                  </span>

                  {settings.enable_service_bookings && (
                    <Button
                      size="sm"
                      variant="default"
                      onClick={() => {
                        setBookingError(null);
                        setBookingModalService(srv);
                        setClientName(user?.full_name || "");
                        setClientPhone("");
                      }}
                      className="text-xs py-1 h-7"
                    >
                      Agendar
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Booking Modal */}
      {bookingModalService && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Agendar Serviço</h3>
                <p className="text-xs text-slate-500">{bookingModalService.name}</p>
              </div>
              <button
                onClick={() => setBookingModalService(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {bookingSuccess ? (
              <div className="p-6 text-center space-y-2 bg-emerald-50 rounded-xl border border-emerald-200">
                <CheckCircle className="w-10 h-10 text-emerald-600 mx-auto" />
                <h4 className="font-bold text-emerald-900">Agendamento Registrado!</h4>
                <p className="text-xs text-emerald-700">
                  O estabelecimento {bookingModalService.business_name} confirmará o horário pelo WhatsApp informado.
                </p>
              </div>
            ) : (
              <form onSubmit={handleConfirmBooking} className="space-y-3 text-xs">
                {bookingError && (
                  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{bookingError}</span>
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Seu Nome
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Seu nome completo"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Telefone / WhatsApp
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="(11) 99999-8888"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Data Desejada
                  </label>
                  <input
                    type="date"
                    required
                    value={bookingDate}
                    onChange={(e) => setBookingDate(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg"
                  />
                </div>

                <div className="p-3 bg-slate-50 rounded-lg text-slate-600 space-y-1">
                  <div className="flex justify-between">
                    <span>Preço estimado:</span>
                    <strong className="text-slate-900">
                      {formatCurrency(bookingModalService.price)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Duração:</span>
                    <span className="text-slate-700">
                      {bookingModalService.duration}
                    </span>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setBookingModalService(null)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" size="sm" disabled={bookingSubmitting} className="gap-1.5">
                    {bookingSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Confirmar Agendamento
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* New Service Modal */}
      {isNewServiceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Novo Serviço</h3>
            {editableBusinesses.length === 0 ? (
              <div className="space-y-3 text-xs text-slate-600">
                <p>
                  Cadastre primeiro um negócio com sua conta para poder adicionar serviços a ele.
                </p>
                <div className="flex justify-end">
                  <Button size="sm" onClick={() => setIsNewServiceModalOpen(false)}>
                    Entendi
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateService} className="space-y-3 text-xs">
                {serviceError && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700">
                    {serviceError}
                  </div>
                )}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Estabelecimento
                  </label>
                  <select
                    value={newServBizId}
                    onChange={(e) => setNewServBizId(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg bg-white"
                  >
                    {editableBusinesses.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nome do Serviço
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Troca de Óleo e Filtros"
                    value={newServName}
                    onChange={(e) => setNewServName(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Preço (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      placeholder="150.00"
                      value={newServPrice}
                      onChange={(e) => setNewServPrice(e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Duração Média
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="1 hora"
                      value={newServDuration}
                      onChange={(e) => setNewServDuration(e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Descrição
                  </label>
                  <textarea
                    rows={2}
                    placeholder="O que está incluso no atendimento..."
                    value={newServDesc}
                    onChange={(e) => setNewServDesc(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsNewServiceModalOpen(false)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" size="sm">
                    Salvar
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
